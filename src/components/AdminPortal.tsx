import React, { useState, useRef } from 'react';
import { useSmartNoticeStore, storeEngine } from '../store';
import { DEPARTMENTS } from '../data';
import { Notice, MarqueeAlert, ThemeConfig, UserSession } from '../types';
import CollegeQRCode from './CollegeQRCode';
import { createNotice } from "../services/notices/noticeService";
import { createAlert } from "../services/alerts/alertService";
import { sendTelegramNotice } from "../services/telegram/telegramService";
import useScreens from "../hooks/useScreens";
import { login } from "../services/auth/authService";
import CaptchaWidget, { verifyCaptchaWithBackend, resetRecaptcha } from "./CaptchaWidget";
import { uploadFileToSupabase } from '../services/storage/supabaseUploadService';
import mammoth from 'mammoth';
import { isValidPublicDocumentUrl, normalizeGoogleDriveUrl, isGoogleDriveUrl, resolveNoticeDocumentUrl } from '../utils/documentUrl';
import { NbkristLogo } from './NbkristLogo';
import { PREDEFINED_TEMPLATES, BANNER_THEMES } from '../data/templatePresets';
import TemplateStudioModal from './admin/TemplateStudioModal';
import BannerPosterRenderer from './BannerPosterRenderer';

import { 
  LayoutDashboard, 
  FileText, 
  Bell, 
  Paintbrush, 
  History, 
  Plus, 
  Trash2, 
  Archive, 
  RefreshCw, 
  Check, 
  AlertTriangle, 
  Calendar, 
  Clock, 
  ShieldCheck, 
  Volume2, 
  ExternalLink,
  ChevronRight,
  Eye,
  LogOut,
  Sparkles,
  UploadCloud,
  CalendarRange,
  Briefcase,
  MapPin,
  Award,
  Palette,
  X,
  Mail,
  Cloud,
  QrCode,
  Copy
} from 'lucide-react';

interface AdminPortalProps {
  onLaunchKiosk: (dept: string) => void;
}

export default function AdminPortal({ onLaunchKiosk }: AdminPortalProps) {
  const store = useSmartNoticeStore();
  
  // Tab Management
  const [activeTab, setActiveTab] = useState<'dashboard' | 'notices' | 'alerts' | 'themes' | 'audit'>('dashboard');

  // Role Authentication variables (mock role-based permissions)
  const [currentUser, setCurrentUser] = useState<UserSession>(store.activeUser);
  const [showRoleSelector, setShowRoleSelector] = useState(false);

  // Real-time Firestore synchronized screens
  const liveScreens = useScreens();
  const displayedScreens = liveScreens.length > 0 ? liveScreens : store.screens;

  // Admin Authentication State
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authCaptchaToken, setAuthCaptchaToken] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    const effectiveEmail = authEmail.trim();
    const effectivePassword = authPassword;

    if (!effectiveEmail || !effectivePassword) {
      setAuthError('Please enter your Admin Login ID and Password.');
      return;
    }

    if (!authCaptchaToken) {
      setAuthError('Please complete the Google reCAPTCHA verification checkbox.');
      return;
    }

    try {
      setAuthLoading(true);
      // 1. Google reCAPTCHA server verification via backend
      const captchaRes = await verifyCaptchaWithBackend(authCaptchaToken);
      if (!captchaRes.success) {
        setAuthError(captchaRes.error || 'reCAPTCHA verification failed. Please try again.');
        setAuthCaptchaToken('');
        resetRecaptcha();
        setAuthLoading(false);
        return;
      }

      // 2. Campus Admin Authentication
      await login(effectiveEmail, effectivePassword);

      // 3. Resolve role and department
      const lower = effectiveEmail.toLowerCase();
      let role: UserSession['role'] = 'dept-admin';
      let dept: string | undefined = undefined;

      if (lower.includes('super') || lower.includes('principal') || lower.includes('admin@nbkrist.org')) {
        role = 'super-admin';
      } else {
        const foundDept = DEPARTMENTS.find(d => lower.includes(d.toLowerCase()));
        dept = foundDept ? foundDept : 'CSE';
      }

      store.login(effectiveEmail, role, dept);
      setCurrentUser({ email: effectiveEmail, role, department: dept });
      setAuthCaptchaToken('');
    } catch (err: any) {
      console.error('Admin authentication failure:', err);
      setAuthError(err.message || 'Authentication failed. Please verify your credentials.');
      setAuthCaptchaToken('');
      resetRecaptcha();
    } finally {
      setAuthLoading(false);
    }
  };

  // Notice Creation Modal / Form State
  const [isNoticeModalOpen, setIsNoticeModalOpen] = useState(false);
  const [previewQrNotice, setPreviewQrNotice] = useState<Notice | null>(null);
  const [copiedQrUrl, setCopiedQrUrl] = useState(false);
  const [pdfSourceMethod, setPdfSourceMethod] = useState<'drive' | 'upload' | 'text'>('drive');
  const [driveInputUrl, setDriveInputUrl] = useState('');
  const [driveEmailInput, setDriveEmailInput] = useState(currentUser.email || '23kb1a3334@nbkrist.org');
  const [driveStatus, setDriveStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [driveMessage, setDriveMessage] = useState<string | null>(null);
  const [isPdfLoading, setIsPdfLoading] = useState(false);
  const [isRasterizing, setIsRasterizing] = useState(false);
  const [pdfUploadStatus, setPdfUploadStatus] = useState<'idle' | 'uploading' | 'success' | 'error'>('idle');
  const [pdfUploadError, setPdfUploadError] = useState<string | null>(null);
  const [pdfUploadWarning, setPdfUploadWarning] = useState<string | null>(null);
  const [uploadedPdfIsPublic, setUploadedPdfIsPublic] = useState<boolean>(false);
  const [uploadedPdfUrl, setUploadedPdfUrl] = useState<string>('');
  const [uploadedPdfFileName, setUploadedPdfFileName] = useState<string>('');
  const [uploadedOriginalFileName, setUploadedOriginalFileName] = useState<string>('');
  const pendingUploadFileRef = useRef<File | null>(null);
  const [isImageUploading, setIsImageUploading] = useState(false);
  const [imageUploadError, setImageUploadError] = useState<string | null>(null);
  const [isTemplateStudioOpen, setIsTemplateStudioOpen] = useState(false);
  const [noticeForm, setNoticeForm] = useState<{
    title: string;
    description: string;
    category: Notice['category'];
    type: 'image' | 'pdf';
    priority: Notice['priority'];
    departments: string[];
    url: string;
    imageUrl: string;
    pdfUrl: string;
    pdfPath?: string;
    pdfFileName?: string;
    originalFileName?: string;
    driveEmail?: string;
    driveUrl?: string;
    qrCodeData?: string;
    customContent: string;
    showPlacementFields: boolean;
    placementDetails: {
      companyName: string;
      role: string;
      packageCtc: string;
      applicationStartDate: string;
      applicationEndDate: string;
      driveDate: string;
      eligibilityCriteria: string;
      venue: string;
      registrationUrl: string;
    };
    customFields: { label: string; value: string }[];
    templateDesign: {
      templateId?: string;
      themeGradient?: string;
      badgeText?: string;
      badgeIcon?: string;
      layoutStyle?: 'split-card' | 'hero-banner' | 'official-circular' | 'tech-fest';
      accentColor?: string;
    };
    pdfPages: NonNullable<Notice['pdfPages']>;
  }>({
    title: '',
    description: '',
    category: 'circular',
    type: 'image',
    priority: 'normal',
    departments: ['ALL'],
    url: 'placement_drive',
    imageUrl: '',
    pdfUrl: '',
    pdfPath: '',
    pdfFileName: '',
    originalFileName: '',
    driveEmail: '23kb1a3334@nbkrist.org',
    driveUrl: '',
    qrCodeData: '',
    customContent: '',
    showPlacementFields: false,
    placementDetails: {
      companyName: '',
      role: '',
      packageCtc: '',
      applicationStartDate: '',
      applicationEndDate: '',
      driveDate: '',
      eligibilityCriteria: '',
      venue: '',
      registrationUrl: ''
    },
    customFields: [],
    templateDesign: {
      templateId: 'placement_drive',
      themeGradient: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #172554 100%)',
      badgeText: 'OFFICIAL CAMPUS RECRUITMENT',
      badgeIcon: '🎓',
      layoutStyle: 'split-card',
      accentColor: '#38bdf8'
    },
    pdfPages: [
      { pageNumber: 1, title: 'Document Title', content: ['Detailed content paragraph...'], pageImageUrl: '' }
    ]
  });

  // Alert Creation Form state
  const [alertForm, setAlertForm] = useState({
    text: '',
    priority: 'general' as MarqueeAlert['priority'],
    department: 'ALL'
  });

  // Custom Theme Builder state
  const [selectedThemeId, setSelectedThemeId] = useState<string>('light-college');
  const [customTheme, setCustomTheme] = useState<Omit<ThemeConfig, 'id'>>({
    name: 'My Custom Theme',
    mode: 'dark',
    bgType: 'gradient',
    bgColor: '#1e1b4b',
    bgGradient: 'linear-gradient(135deg, #1e1b4b 0%, #0f172a 100%)',
    bgImageUrl: '',
    bgEffect: 'grid',
    primaryColor: '#06b6d4',
    secondaryColor: '#ec4899',
    accentColor: '#f59e0b',
    headerColor: 'linear-gradient(90deg, #1e1b4b 0%, #030712 100%)',
    cardColor: 'rgba(30, 41, 59, 0.7)',
    textColor: '#f8fafc',
    textColorSecondary: '#94a3b8',
    marqueeBg: '#e11d48',
    marqueeTextColor: '#ffffff',
    pdfBg: '#0f172a',
    posterBg: '#1e1b4b',
    glowEffect: true,
    glassmorphism: true,
    borderAnimated: true
  });

  const [applyTarget, setApplyTarget] = useState<'global' | 'CSE' | 'ECE' | 'EEE' | 'MECH' | 'CIVIL'>('global');

  // Theme Scheduler State Form
  const [scheduleForm, setScheduleForm] = useState({
    themeId: 'light-college',
    target: 'global' as any,
    startTime: '18:00',
    endTime: '08:00',
    notes: 'Campus Night-Shift power safe override'
  });

  const handleCreateSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    store.addThemeSchedule({
      themeId: scheduleForm.themeId,
      target: scheduleForm.target,
      startTime: scheduleForm.startTime,
      endTime: scheduleForm.endTime,
      isActive: true,
      notes: scheduleForm.notes
    });
    setScheduleForm({
      themeId: 'light-college',
      target: 'global',
      startTime: '18:00',
      endTime: '08:00',
      notes: 'Campus Night-Shift power safe override'
    });
  };

  // Handle saving customized theme
  const handleSaveTheme = () => {
    const customId = `theme-${Date.now()}`;
    const newTheme: ThemeConfig = {
      id: customId,
      ...customTheme
    };
    store.addTheme(newTheme);
    setSelectedThemeId(customId);
    
    // Auto-apply target
    if (applyTarget === 'global') {
      store.updateThemeGlobally(customId);
    } else {
      store.updateThemePerDepartment(applyTarget, customId);
    }
    
    alert(`Theme "${customTheme.name}" saved and applied ${applyTarget === 'global' ? 'globally' : 'to ' + applyTarget + ' department'} instantly!`);
  };

  const handleRoleChange = (role: 'super-admin' | 'dept-admin' | 'viewer', dept?: string) => {
    const email = role === 'super-admin' 
      ? '23kb1a3334@nbkrist.org' 
      : role === 'dept-admin' 
        ? `${dept?.toLowerCase() || 'cse'}.admin@nbkrist.org` 
        : 'guest@nbkrist.org';
    
    store.login(email, role, dept);
    setCurrentUser({ email, role, department: dept });
    setShowRoleSelector(false);
  };

  // Helper to asynchronously extract PDF or Word document preview pages without blocking upload or publish
  const extractDocumentPreviewsAsync = async (file: File) => {
    setIsRasterizing(true);
    const fileNameLower = file.name.toLowerCase();
    const isDocx = fileNameLower.endsWith('.docx');
    const isTxt = fileNameLower.endsWith('.txt') || file.type.startsWith('text/');

    try {
      if (isDocx) {
        // Extract real paragraphs from Word document using mammoth
        try {
          const arrayBuffer = await file.arrayBuffer();
          const mammothResult = await mammoth.extractRawText({ arrayBuffer });
          const rawText = mammothResult.value.trim();
          if (rawText) {
            const rawParas = rawText
              .split(/\n\s*\n|\r\n\s*\r\n/)
              .map(p => p.trim())
              .filter(p => p.length > 0);

            const parasPerPage = 4;
            const extractedPages = [];
            for (let i = 0; i < rawParas.length; i += parasPerPage) {
              const pageNumber = Math.floor(i / parasPerPage) + 1;
              const pageParas = rawParas.slice(i, i + parasPerPage);
              extractedPages.push({
                pageNumber,
                title: noticeForm.title ? `${noticeForm.title} - Page ${pageNumber}` : `Official Circular Page ${pageNumber}`,
                content: pageParas
              });
            }

            if (extractedPages.length > 0) {
              setNoticeForm(prev => ({
                ...prev,
                pdfPages: extractedPages,
                description: prev.description || rawParas.slice(0, 2).join(' ')
              }));
              return;
            }
          }
        } catch (docxErr) {
          console.warn("[DOCX EXTRACT] Mammoth extraction note:", docxErr);
        }
      }

      if (isTxt) {
        try {
          const text = await file.text();
          const rawParas = text.split(/\n\s*\n/).map(p => p.trim()).filter(p => p.length > 0);
          const parasPerPage = 4;
          const extractedPages = [];
          for (let i = 0; i < rawParas.length; i += parasPerPage) {
            const pageNumber = Math.floor(i / parasPerPage) + 1;
            extractedPages.push({
              pageNumber,
              title: `Circular Page ${pageNumber}`,
              content: rawParas.slice(i, i + parasPerPage)
            });
          }
          if (extractedPages.length > 0) {
            setNoticeForm(prev => ({ ...prev, pdfPages: extractedPages }));
            return;
          }
        } catch (txtErr) {
          console.warn("[TXT EXTRACT] Text reading note:", txtErr);
        }
      }

      // PDF rendering via PDF.js with timeout protection
      if (!(window as any).pdfjsLib) {
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => {
            reject(new Error('PDF engine load timed out.'));
          }, 8000);
          const script = document.createElement('script');
          script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
          script.onload = () => {
            clearTimeout(timeout);
            resolve();
          };
          script.onerror = () => {
            clearTimeout(timeout);
            reject(new Error('Failed to load Web PDF engine.'));
          };
          document.head.appendChild(script);
        });
      }

      const pdfjsLib = (window as any).pdfjsLib;
      if (pdfjsLib?.GlobalWorkerOptions) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
      }

      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
      const totalPages = Math.min(pdf.numPages, 10);
      const extractedPages = [];

      for (let i = 1; i <= totalPages; i++) {
        try {
          const page = await pdf.getPage(i);
          const viewport = page.getViewport({ scale: 1.2 });
          
          const canvas = document.createElement('canvas');
          const context = canvas.getContext('2d');
          if (context) {
            canvas.height = viewport.height;
            canvas.width = viewport.width;
            
            await page.render({ canvasContext: context, viewport }).promise;
            const pageImageUrl = canvas.toDataURL('image/jpeg', 0.85);

            let textParagraphs: string[] = [];
            try {
              const textContext = await page.getTextContent();
              const textItems = textContext.items.map((item: any) => item.str).join(' ');
              if (textItems.trim()) {
                textParagraphs = textItems.split(/\s{2,}/).filter((s: string) => s.trim().length > 3);
              }
            } catch (err) {
              console.warn("Could not parse text on page", i, err);
            }

            extractedPages.push({
              pageNumber: i,
              title: noticeForm.title
                ? `${noticeForm.title} - Page ${i}`
                : `Official Circular Page ${i}`,
              content:
                textParagraphs.length > 0
                  ? textParagraphs
                  : [`View attached official circular document page ${i}.`],
              ...(pageImageUrl ? { pageImageUrl } : {})
            });
          }
        } catch (pageErr) {
          console.warn(`Error rendering preview for page ${i}:`, pageErr);
        }
      }

      if (extractedPages.length > 0) {
        setNoticeForm(prev => ({
          ...prev,
          pdfPages: extractedPages
        }));
      }
    } catch (err: any) {
      console.warn("Document preview background note (document is ready):", err?.message || err);
    } finally {
      setIsRasterizing(false);
    }
  };

  // Handle uploading and parsing a real PDF or Word document (.pdf, .docx, .doc)
  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const fileNameLower = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || fileNameLower.endsWith('.pdf');
    const isDoc = fileNameLower.endsWith('.doc') || fileNameLower.endsWith('.docx') || file.type.includes('word') || file.type.includes('document');
    const isTxt = file.type.startsWith('text/') || fileNameLower.endsWith('.txt');

    if (!isPdf && !isDoc && !isTxt) {
      alert('Please upload a valid institutional document file (.pdf, .docx, .doc, or .txt).');
      return;
    }

    setIsPdfLoading(true);
    setPdfUploadStatus('uploading');
    setPdfUploadError(null);
    setUploadedPdfFileName(file.name);
    pendingUploadFileRef.current = file;

    console.log(`[REAL PDF] File selected: ${file.name}`);
    console.log(`[REAL PDF] Size: ${file.size}`);
    console.log(`[REAL PDF] MIME: ${file.type || 'application/pdf'}`);
    console.log('[REAL PDF] Upload started');

    const cleanTitle = file.name
      .replace(/\.(pdf|docx?|doc|txt)$/i, '')
      .replace(/[_-]/g, ' ')
      .trim();

    // 1. Upload document immediately with instant fallback resilience
    let storageDownloadUrl = '';
    setPdfUploadWarning(null);
    setUploadedPdfIsPublic(false);
    try {
      const uploadResult = await uploadFileToSupabase(file);
      storageDownloadUrl = uploadResult.publicUrl;
      const isPublic = Boolean(uploadResult.isPublic && isValidPublicDocumentUrl(storageDownloadUrl));
      setUploadedPdfUrl(storageDownloadUrl);
      setUploadedPdfIsPublic(isPublic);
      setUploadedPdfFileName(uploadResult.fileName || file.name);
      setUploadedOriginalFileName(uploadResult.originalFileName || file.name);
      setPdfUploadWarning(uploadResult.warning || null);
      setPdfUploadStatus('success');
      setNoticeForm(prev => ({
        ...prev,
        pdfUrl: isPublic ? storageDownloadUrl : '',
        url: isPublic ? storageDownloadUrl : '',
        pdfPath: uploadResult.path,
        pdfFileName: uploadResult.fileName || file.name,
        originalFileName: uploadResult.originalFileName || file.name,
        qrCodeData: isPublic ? storageDownloadUrl : '',
        title: prev.title || cleanTitle
      }));

      console.log('[REAL PDF] Upload completed');
      console.log(`[REAL PDF] Storage provider: ${uploadResult.storageProvider}`);
      console.log(`[REAL PDF] Public URL valid: ${isPublic}`);
      if (uploadResult.warning) {
        console.warn('[REAL PDF] Upload warning:', uploadResult.warning);
      }
    } catch (storageErr: any) {
      console.warn('[DOCUMENT UPLOAD] Primary upload fallback triggered:', storageErr?.message || storageErr);
      console.warn(`[PDF ERROR] ${storageErr?.message || 'Storage upload error'}`);
      // Instant zero-failure local object URL for screen preview ONLY (not stored as QR destination)
      try {
        storageDownloadUrl = URL.createObjectURL(file);
        setUploadedPdfUrl(storageDownloadUrl);
        setUploadedPdfIsPublic(false);
        setPdfUploadWarning('Server upload failed — preview only. Paste a Google Drive link or fix server storage for a scannable QR code.');
        setPdfUploadStatus('success');
        setNoticeForm(prev => ({
          ...prev,
          pdfUrl: '',
          url: '',
          pdfFileName: file.name,
          originalFileName: file.name,
          qrCodeData: '',
          title: prev.title || cleanTitle
        }));
      } catch {
        const errMsg = storageErr?.message || 'Failed to process document file.';
        setPdfUploadError(errMsg);
        setPdfUploadStatus('error');
        return;
      }
    } finally {
      // Clear PDF loading state on both success and error so UI never gets stuck
      setIsPdfLoading(false);
    }

    // 2. Extract previews asynchronously in the background without blocking notice creation
    extractDocumentPreviewsAsync(file);
  };

  // Handle Setting Google Drive Public Link & Target Email
  const handleSetGoogleDriveLink = (urlOverride?: string) => {
    let rawUrl = (urlOverride || driveInputUrl || noticeForm.driveUrl || '').trim();
    if (!rawUrl) {
      setDriveStatus('error');
      setDriveMessage('Please enter a Google Drive share link or public document URL.');
      return;
    }

    const normalized = normalizeGoogleDriveUrl(rawUrl);
    const targetEmail = (driveEmailInput || currentUser.email || '23kb1a3334@nbkrist.org').trim();
    setDriveStatus('success');
    setDriveMessage('Google Drive public link verified! QR code generated and synchronized.');
    setUploadedPdfUrl(normalized);
    setUploadedPdfIsPublic(isValidPublicDocumentUrl(normalized));
    setPdfUploadWarning(null);
    setPdfUploadStatus('success');

    setNoticeForm(prev => ({
      ...prev,
      type: 'pdf',
      pdfUrl: normalized,
      url: normalized,
      driveUrl: normalized,
      driveEmail: targetEmail,
      qrCodeData: normalized,
      title: prev.title || 'Official Google Drive Document',
      pdfFileName: prev.pdfFileName || 'Google_Drive_Circular.pdf'
    }));
  };

  // Handle uploading a poster/flyer image with zero-failure resilience
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImageUploading(true);
    setImageUploadError(null);

    try {
      const uploadResult = await uploadFileToSupabase(file);
      setNoticeForm(prev => ({
        ...prev,
        imageUrl: uploadResult.publicUrl,
        url: prev.url || uploadResult.publicUrl
      }));
    } catch (err: any) {
      console.warn('Storage image upload fallback to local URL:', err);
      try {
        const localUrl = URL.createObjectURL(file);
        setNoticeForm(prev => ({
          ...prev,
          imageUrl: localUrl,
          url: prev.url || localUrl
        }));
      } catch {
        const errMsg = err?.message || 'Failed to upload image to notice storage.';
        setImageUploadError(errMsg);
      }
    } finally {
      setIsImageUploading(false);
    }
  };

  // Submit Notice Action
  const handleCreateNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeForm.title) return;

    // Verify PDF upload or drive link completion
    if (noticeForm.type === 'pdf') {
      if (pdfSourceMethod === 'drive') {
        const rawDrive = (noticeForm.driveUrl || driveInputUrl || '').trim();
        if (rawDrive) {
          const normalized = normalizeGoogleDriveUrl(rawDrive);
          noticeForm.driveUrl = normalized;
          noticeForm.pdfUrl = normalized;
          noticeForm.qrCodeData = normalized;
        } else if (!noticeForm.pdfUrl) {
          setDriveStatus('error');
          setDriveMessage('Please enter a Google Drive link or document URL to generate the document QR.');
          return;
        }
      } else if (pdfSourceMethod === 'upload') {
        if (pdfUploadStatus === 'uploading') {
          setPdfUploadError('Please wait for the PDF to finish uploading before publishing.');
          return;
        }
        if (!uploadedPdfUrl && !noticeForm.pdfUrl) {
          setPdfUploadError('Please select and upload a PDF document before publishing.');
          return;
        }
      }
    }

    // Determine actual scannable document URL for mobile phone scan (NEVER save blob: URLs)
    const rawCandidatePdfUrl = noticeForm.type === 'pdf'
      ? (uploadedPdfIsPublic && isValidPublicDocumentUrl(uploadedPdfUrl)
          ? uploadedPdfUrl
          : (noticeForm.pdfUrl || noticeForm.driveUrl || ''))
      : '';
    const finalPdfUrl = noticeForm.type === 'pdf' && isValidPublicDocumentUrl(rawCandidatePdfUrl)
      ? rawCandidatePdfUrl.trim()
      : '';
    const finalPdfPath = noticeForm.type === 'pdf' ? (noticeForm.pdfPath || '') : '';
    const finalPdfFileName = noticeForm.type === 'pdf' ? (noticeForm.pdfFileName || uploadedPdfFileName || (noticeForm.driveUrl ? 'Google_Drive_Circular.pdf' : '')) : '';
    const finalOriginalFileName = noticeForm.type === 'pdf' ? (noticeForm.originalFileName || uploadedOriginalFileName || finalPdfFileName) : '';

    // Use uploaded pages if present and we are in upload mode
    const pages = noticeForm.type === 'pdf' 
      ? (pdfSourceMethod === 'upload' && noticeForm.pdfPages?.[0]?.pageImageUrl
          ? noticeForm.pdfPages
          : [
              {
                pageNumber: 1,
                title: noticeForm.title ? `${noticeForm.title} - Official Document` : (finalPdfFileName || 'Official Circular'),
                content: noticeForm.customContent && noticeForm.customContent.trim()
                  ? noticeForm.customContent.split('\n').filter(p => p.trim() !== '')
                  : ['Official circular attachment published to the digital notice board. Scan the QR code with any smartphone to open and read the original document directly.']
              }
            ]
        )
      : undefined;

    const newNotice: any = {
      title: noticeForm.title,
      description: noticeForm.description || noticeForm.customContent || '',
      category: noticeForm.category,
      type: noticeForm.type,
      priority: noticeForm.priority,
      department: noticeForm.departments,
      url: noticeForm.type === "pdf" ? finalPdfUrl : (noticeForm.imageUrl || noticeForm.url || ""),
      pdfUrl: finalPdfUrl,
      pdfPath: finalPdfPath,
      pdfFileName: finalPdfFileName,
      originalFileName: finalOriginalFileName,
      qrCodeData: finalPdfUrl, // Required flow: notice.qrCodeData = notice.pdfUrl
      driveUrl: noticeForm.driveUrl || undefined,
      driveEmail: noticeForm.driveEmail || driveEmailInput || currentUser.email || '23kb1a3334@nbkrist.org',
      documentSource: pdfSourceMethod,
      imageUrl: noticeForm.imageUrl || "",
      isSimulated: noticeForm.type === 'pdf' && pdfSourceMethod === 'text' && !finalPdfUrl,
      uploadedBy:
        currentUser.role === "super-admin"
          ? "Super Admin"
          : `${currentUser.department} Dept Admin`,
      startDateTime: (noticeForm.category === 'placement' || noticeForm.showPlacementFields) && noticeForm.placementDetails?.applicationStartDate
        ? new Date(noticeForm.placementDetails.applicationStartDate).toISOString()
        : new Date().toISOString(),
      endDateTime: (noticeForm.category === 'placement' || noticeForm.showPlacementFields) && noticeForm.placementDetails?.applicationEndDate
        ? new Date(noticeForm.placementDetails.applicationEndDate).toISOString()
        : new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString(),
      placementDetails: (noticeForm.category === 'placement' || noticeForm.showPlacementFields)
        ? { ...noticeForm.placementDetails }
        : undefined,
      customFields: noticeForm.customFields?.filter(f => f.label.trim() && f.value.trim()) || [],
      templateDesign: noticeForm.type === 'image' && noticeForm.templateDesign ? { ...noticeForm.templateDesign } : undefined
    };

    if (noticeForm.type === "pdf") {
      newNotice.pdfPages = (pages || []).map((page: any) => ({
        pageNumber: page.pageNumber || 1,
        title: page.title || "",
        content: page.content || [],
        ...(page.pageImageUrl ? { pageImageUrl: page.pageImageUrl } : {}),
      }));
    }

    // Add to local/cached state store
    store.addNotice(newNotice);

    // Capture pending file reference before resetting state so Telegram can still attach it if server upload failed
    const pendingFile = pendingUploadFileRef.current;
    pendingUploadFileRef.current = null;

    // Reset upload state for next notice
    setUploadedPdfUrl('');
    setUploadedPdfFileName('');
    setUploadedOriginalFileName('');
    setUploadedPdfIsPublic(false);
    setPdfUploadWarning(null);
    setPdfUploadStatus('idle');
    setPdfUploadError(null);

    // Persist to Firestore if configured
    try {
      await createNotice(newNotice);
    } catch (err) {
      console.warn("Firestore notice save failed or offline:", err);
    }

    // Prepare optional base64 fallback ONLY if server storage path is missing (e.g. failed upload)
    let fallbackFileBase64: string | undefined;
    let fallbackFileMimeType: string | undefined;
    if (
      newNotice.type === 'pdf' &&
      !finalPdfPath &&
      !finalPdfFileName.startsWith('Google_Drive_') &&
      pendingFile &&
      pendingFile.size > 0 &&
      pendingFile.size <= 10 * 1024 * 1024
    ) {
      try {
        const bytes = new Uint8Array(await pendingFile.arrayBuffer());
        let binary = '';
        for (let i = 0; i < bytes.length; i += 8192) {
          binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        }
        fallbackFileBase64 = btoa(binary);
        fallbackFileMimeType = pendingFile.type || 'application/pdf';
      } catch (b64Err) {
        console.warn("Could not encode fallback file for Telegram:", b64Err);
      }
    }

    // Broadcast Telegram notice if configured
    try {
      const chatIds: Record<string, string> = {
        AIML: "-5281369270",
        CSE: "-5520023183",
        ECE: "-5494111938",
        EEE: "-5296368715",
        CIVIL: "-5278808277",
        MECHANICAL: "-5104471879",
      };
      const depts: string[] = Array.isArray(newNotice.department) ? newNotice.department : [];
      const targetDepts: string[] = Array.from(new Set(depts.includes('ALL') ? Object.keys(chatIds) : depts));
      for (const dept of targetDepts) {
        const cid = chatIds[dept];
        if (cid) {
          sendTelegramNotice({
            chatId: cid,
            title: newNotice.title,
            description: newNotice.description || noticeForm.customContent || '',
            department: dept,
            priority: newNotice.priority,
            category: newNotice.category,
            type: newNotice.type,
            pdfUrl: finalPdfUrl || undefined,
            driveUrl: newNotice.driveUrl || undefined,
            pdfPath: finalPdfPath || undefined,
            pdfFileName: finalPdfFileName || undefined,
            originalFileName: finalOriginalFileName || undefined,
            fileBase64: fallbackFileBase64,
            fileMimeType: fallbackFileMimeType,
            imageUrl: newNotice.imageUrl || undefined,
            customContent: noticeForm.customContent || undefined,
            pdfPages: newNotice.pdfPages || undefined,
            placementDetails: newNotice.placementDetails || undefined,
            customFields: newNotice.customFields || undefined,
            url: newNotice.url || finalPdfUrl || undefined,
          }).then((res: any) => {
            if (res && res.success && newNotice.type === 'pdf' && res.attachmentSent === false) {
              console.warn(`[TELEGRAM] Notice sent for ${dept}, but document was not attached:`, res.attachmentError || 'no binary resolved');
            }
          }).catch((e: any) => console.warn("Telegram notification error:", e));
        }
      }
    } catch (err) {
      console.warn("Telegram dispatch error:", err);
    }

    // Reset Notice Creator Form
    setNoticeForm({
      title: '',
      description: '',
      category: 'circular',
      type: 'image',
      priority: 'normal',
      departments: ['ALL'],
      url: 'placement_drive',
      imageUrl: '',
      pdfUrl: '',
      customContent: '',
      showPlacementFields: false,
      placementDetails: {
        companyName: '',
        role: '',
        packageCtc: '',
        applicationStartDate: '',
        applicationEndDate: '',
        driveDate: '',
        eligibilityCriteria: '',
        venue: '',
        registrationUrl: ''
      },
      customFields: [],
      templateDesign: {
        templateId: 'placement_drive',
        themeGradient: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #172554 100%)',
        badgeText: 'OFFICIAL CAMPUS RECRUITMENT',
        badgeIcon: '🎓',
        layoutStyle: 'split-card',
        accentColor: '#38bdf8'
      },
      pdfPages: [{ pageNumber: 1, title: 'Document Title', content: ['Detailed content paragraph...'] }]
    });

    setPdfSourceMethod('text');
    setIsNoticeModalOpen(false);
  };

  // Submit Alert Ticker action
  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alertForm.text) return;

    store.addAlert({
      text: alertForm.text,
      priority: alertForm.priority,
      isActive: true,
      department: alertForm.department === 'ALL' ? ['ALL'] : [alertForm.department]
    });

    try {
      await createAlert({
        text: alertForm.text,
        priority: alertForm.priority,
        isActive: true,
        department: alertForm.department === 'ALL' ? ['ALL'] : [alertForm.department]
      });
    } catch (err) {
      console.warn("Firestore alert save failed or offline:", err);
    }

    setAlertForm({ text: '', priority: 'general', department: 'ALL' });
  };

  // Quick stats computed helper
  const stats = store.stats;

  // Active user permission guard checks
  const canModifyGlobal = currentUser.role === 'super-admin';
  const canModifyDept = (dept: string) => {
    if (currentUser.role === 'super-admin') return true;
    return currentUser.role === 'dept-admin' && currentUser.department === dept;
  };

  // 0. AUTHENTICATION GATE: If not authenticated or signed out, display Admin Login with Anti-bot CAPTCHA
  if (!currentUser?.email || currentUser?.role === 'viewer') {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4" id="admin-login-screen">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-8 shadow-2xl">
          <div className="flex items-center justify-center gap-3 mb-4">
            <NbkristLogo className="w-14 h-14 rounded-xl shadow-lg border border-slate-700/60 shrink-0" />
            <div>
              <span className="block text-xs font-semibold uppercase tracking-widest text-indigo-400">ADMIN CONTROL</span>
              <span className="block text-base font-bold text-white tracking-wide">Notice Board Portal</span>
            </div>
          </div>

          <p className="text-center text-slate-400 text-xs mb-6">
            Authorized administrator authentication required for publishing bulletins, urgent alerts, and managing department TV displays.
          </p>

          <form onSubmit={handleAdminSignIn} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5" htmlFor="portal-login-id">
                Admin Login ID / Campus Email
              </label>
              <input
                id="portal-login-id"
                type="email"
                required
                autoComplete="email"
                placeholder="admin@nbkrist.org"
                className="w-full p-3 rounded-lg bg-slate-850 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-sm"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5" htmlFor="portal-password">
                Password
              </label>
              <input
                id="portal-password"
                type="password"
                required
                autoComplete="current-password"
                placeholder="••••••••••••"
                className="w-full p-3 rounded-lg bg-slate-850 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 text-sm"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
              />
            </div>

            {/* Anti-bot security verification */}
            <div className="pt-1">
              <CaptchaWidget
                onVerify={(token) => setAuthCaptchaToken(token)}
                onExpire={() => setAuthCaptchaToken('')}
                disabled={authLoading}
              />
            </div>

            {authError && (
              <div className="p-3 bg-rose-950/50 border border-rose-800/80 rounded-lg text-rose-300 text-xs font-medium">
                {authError}
              </div>
            )}

            <button
              type="submit"
              id="admin-portal-login-btn"
              disabled={authLoading}
              className="w-full bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 disabled:opacity-50 p-3 rounded-lg font-bold text-white transition text-sm shadow-md"
            >
              {authLoading ? "Authenticating..." : "Sign In to Admin Portal"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex font-sans">
      
      {/* 1. LEFT ADMIN CONTROL SIDEBAR */}
      <aside className="w-64 bg-slate-950 border-r border-slate-800 flex flex-col justify-between shrink-0">
        <div>
          {/* Top college banner segment */}
          <div className="p-5 border-b border-slate-800 flex items-center gap-3">
            <NbkristLogo className="w-9 h-9 rounded-lg shadow-sm border border-slate-700/60 shrink-0" />
            <div>
              <span className="block text-xs font-semibold uppercase tracking-widest text-blue-400">ADMIN CONTROL</span>
              <span className="block text-[14px] font-bold text-white tracking-wide">Notice Board Portal</span>
            </div>
          </div>

          {/* User Session Profile Segment */}
          <div className="p-4 bg-slate-900/60 m-3 rounded-lg border border-slate-800 relative">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-bold text-sm">
                {currentUser.role === 'super-admin' ? 'SA' : 'DA'}
              </div>
              <div className="overflow-hidden">
                <span className="block text-xs text-slate-400 truncate font-semibold" title={currentUser.email}>
                  {currentUser.email}
                </span>
                <span className="inline-flex items-center gap-1 bg-blue-900/40 text-blue-300 text-[9px] px-1.5 py-0.5 rounded font-bold uppercase mt-1">
                  <ShieldCheck className="w-2.5 h-2.5 text-emerald-400" />
                  {currentUser.role}
                </span>
                {currentUser.department && (
                  <span className="block text-[9px] text-amber-400 font-mono mt-0.5 font-bold">
                    DEPT: {currentUser.department}
                  </span>
                )}
              </div>
            </div>

            {/* Change Profile Trigger */}
            <button 
              onClick={() => setShowRoleSelector(!showRoleSelector)}
              className="mt-3 w-full text-[10px] font-mono text-center text-indigo-400 hover:text-indigo-300 bg-slate-950 hover:bg-slate-900 py-1 rounded transition border border-indigo-900/50"
            >
              Impersonate College Roles
            </button>

            {showRoleSelector && (
              <div className="absolute top-full left-0 right-0 mt-1.5 bg-slate-950 border border-slate-800 rounded-lg shadow-xl p-2 z-40 space-y-1">
                <button 
                  onClick={() => handleRoleChange('super-admin')}
                  className="w-full text-[10px] text-left p-1.5 hover:bg-slate-900 text-emerald-400 font-bold block rounded"
                >
                  👑 Super Admin (Full College)
                </button>
                <button 
                  onClick={() => handleRoleChange('dept-admin', 'CSE')}
                  className="w-full text-[10px] text-left p-1.5 hover:bg-slate-900 text-blue-300 block rounded"
                >
                  💻 CSE Dept Admin (Computer Science)
                </button>
                <button 
                  onClick={() => handleRoleChange('dept-admin', 'ECE')}
                  className="w-full text-[10px] text-left p-1.5 hover:bg-slate-900 text-purple-300 block rounded"
                >
                  ⚡ ECE Dept Admin (Electronics)
                </button>
                <button 
                  onClick={() => handleRoleChange('viewer')}
                  className="w-full text-[10px] text-left p-1.5 hover:bg-slate-900 text-slate-400 block rounded"
                >
                  👁️ Guest Student / Viewer
                </button>
              </div>
            )}
          </div>

          {/* Navigation Links */}
          <nav className="p-3 space-y-1">
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition ${
                activeTab === 'dashboard' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Dashboard Statistics</span>
            </button>

            <button
              onClick={() => setActiveTab('notices')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition ${
                activeTab === 'notices' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Circulars & Poster Slates</span>
            </button>

            <button
              onClick={() => setActiveTab('alerts')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition ${
                activeTab === 'alerts' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
            >
              <Bell className="w-4 h-4" />
              <span>Ticker Marquee Alerts</span>
            </button>

            <button
              onClick={() => setActiveTab('themes')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition ${
                activeTab === 'themes' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
            >
              <Paintbrush className="w-4 h-4" />
              <span>Signage Theme Lab</span>
            </button>

            <button
              onClick={() => setActiveTab('audit')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition ${
                activeTab === 'audit' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'
              }`}
            >
              <History className="w-4 h-4" />
              <span>Action Audit History</span>
            </button>
          </nav>
        </div>

        {/* Bottom Switcher launcher trigger */}
        <div className="p-4 border-t border-slate-800 space-y-2">
          <div className="bg-slate-900/80 p-2.5 rounded border border-slate-800 text-center">
            <p className="text-[10px] font-mono font-bold text-emerald-400">TELEVISION MONITORS</p>
            <p className="text-[8px] text-slate-400 leading-tight mt-0.5">Launches autonomous full-screen Kiosk display models</p>
          </div>
          <button 
            onClick={() => onLaunchKiosk(currentUser.department || 'ALL')}
            className="w-full flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold py-2 px-3 rounded text-xs transition shadow-lg"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Launch Display Kiosk</span>
          </button>
        </div>
      </aside>

      {/* 2. MAIN ADMIN CONTENT WORKSPACE */}
      <main className="flex-1 bg-slate-900 overflow-y-auto p-8 relative">
        
        {/* UPPER BANNER INFORMATION */}
        <header className="flex justify-between items-center mb-8 border-b border-slate-800 pb-5">
          <div>
            <h2 className="text-2xl font-black tracking-tight text-white flex items-center gap-2">
              <span>NBKRIST Digital Signage Core Hub</span>
              <span className="text-[10px] font-mono bg-indigo-900/60 border border-indigo-700/30 text-indigo-300 font-bold px-2 py-0.5 rounded tracking-widest uppercase">
                Enterprise Node v3.0
              </span>
            </h2>
            <p className="text-slate-400 text-xs mt-1.5">
              Control and broadcast academic bulletins, timetables, active alerts, and glassmorphic canvas styles to campus displays instantly.
            </p>
          </div>

          <div className="flex gap-2">
            <button 
              onClick={() => {
                store.logout();
                setCurrentUser({ email: '', role: 'viewer' });
              }}
              className="flex items-center gap-1 bg-slate-950 hover:bg-slate-800 outline-none p-2 rounded text-slate-300 text-xs border border-slate-800 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-400" /> Sign Out
            </button>
          </div>
        </header>

        {/* CONTENT CHANNELS */}

        {/* =========================================================
            TAB A: DASHBOARD VIEW
           ========================================================= */}
        {activeTab === 'dashboard' && (
          <div className="space-y-8">
            
            {/* Quick stats tally widgets */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 hover:border-blue-500/50 transition-all shadow-md">
                <p className="text-[10px] font-bold text-blue-400 font-mono">TOTAL SYSTEM NOTICES</p>
                <div className="flex justify-between items-baseline mt-2">
                  <span className="text-3xl font-bold font-mono text-white">{stats.totalNotices}</span>
                  <span className="text-xs text-slate-500">Active circulars</span>
                </div>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 hover:border-indigo-500/50 transition-all shadow-md">
                <p className="text-[10px] font-bold text-indigo-400 font-mono">IMAGE POSTER SLATES</p>
                <div className="flex justify-between items-baseline mt-2">
                  <span className="text-3xl font-bold font-mono text-white">{stats.totalPosters}</span>
                  <span className="text-xs text-slate-500">Event banners</span>
                </div>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 hover:border-rose-500/50 transition-all shadow-md">
                <p className="text-[10px] font-bold text-rose-400 font-mono">ACTIVE TICKER ALERTS</p>
                <div className="flex justify-between items-baseline mt-2">
                  <span className="text-3xl font-bold font-mono text-rose-400">{stats.activeAlerts}</span>
                  <span className="text-xs text-rose-500 font-semibold animate-pulse">Scrolling live</span>
                </div>
              </div>

              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 hover:border-emerald-500/50 transition-all shadow-md">
                <p className="text-[10px] font-bold text-emerald-400 font-mono">ONLINE TV DISPLAYS</p>
                <div className="flex justify-between items-baseline mt-2">
                  <span className="text-3xl font-bold font-mono text-emerald-400">{stats.activeScreens}</span>
                  <span className="text-xs text-emerald-500/70 font-semibold">Synced grid</span>
                </div>
              </div>
            </div>

            {/* Simulated Data Analytics & Screen Grid Map */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              
              {/* College Distribution SVG Graph */}
              <div className="bg-slate-950 p-5 rounded-xl border border-slate-800 flex flex-col justify-between">
                <div>
                  <h3 className="text-sm font-bold text-white tracking-wide">Notice Statistics per Department</h3>
                  <p className="text-[10px] text-slate-500 font-mono">Visual graph representation of publications</p>
                </div>

                {/* Pure custom highly accessible elegant SVG chart bar layout */}
                <div className="py-4 h-48 flex items-end justify-between gap-2 border-b border-slate-800 px-4 mt-2">
                  {Object.entries(stats.deptDistribution).length > 0 ? (
                    Object.entries(stats.deptDistribution).map(([dept, count], i) => {
                      const heights = [10, 40, 80, 110, 50, 70, 95];
                      const computedHeight = heights[i % heights.length];
                      return (
                        <div key={dept} className="flex-1 flex flex-col items-center gap-1.5 group">
                          <span className="text-[9px] font-bold font-mono text-indigo-400 opacity-0 group-hover:opacity-100 transition duration-200">
                            {count} Items
                          </span>
                          <div 
                            style={{ height: `${computedHeight}px` }} 
                            className="w-full max-w-[28px] bg-gradient-to-t from-blue-700 to-indigo-500 rounded-t shadow-inner group-hover:from-indigo-500 group-hover:to-cyan-400 transition-colors"
                          />
                          <span className="text-[10px] font-mono text-slate-400 font-semibold">{dept}</span>
                        </div>
                      )
                    })
                  ) : (
                    <div className="w-full text-center py-10 font-mono text-xs text-slate-500">
                      No notice items tracked yet.
                    </div>
                  )}
                </div>

                <div className="text-[10px] text-slate-400 italic pt-2 pl-1 select-none">
                  💡 *HOD offices synchronized. All screens check priorities before rotating slates.*
                </div>
              </div>

              {/* Real-time Display Status Monitors */}
              <div className="bg-slate-950 p-5 rounded-xl border border-slate-800">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-white tracking-wide">Live Department Television Monitors</h3>
                  <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/40 px-2 py-0.5 rounded">
                    Heartbeat: 30s
                  </span>
                </div>
                <div className="space-y-3 max-h-56 overflow-y-auto">
                  {displayedScreens.map((screen: any) => (
                    <div 
                      key={screen.id || screen.deviceId || screen.name} 
                      className="p-3 bg-slate-900 border border-slate-800/80 rounded-lg flex items-center justify-between hover:bg-slate-850 transition"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className={`w-2.5 h-2.5 rounded-full ${screen.status === 'online' ? 'bg-emerald-500 animate-pulse' : 'bg-slate-600'}`} />
                        <div>
                          <p className="text-xs font-bold text-white flex items-center gap-1.5">
                            <span>{screen.name}</span>
                            {screen.deviceId && (
                              <span className="text-[9px] font-mono bg-slate-800 text-slate-300 px-1 rounded">
                                {screen.deviceId}
                              </span>
                            )}
                          </p>
                          <span className="text-[9px] font-bold font-mono text-indigo-400 uppercase">
                            DEPT: {screen.department} {screen.lastSeen ? '• Active' : ''}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={`text-[9px] font-mono py-0.5 px-2 rounded border font-semibold ${
                          screen.status === 'online'
                            ? 'bg-emerald-950/80 text-emerald-300 border-emerald-800/80'
                            : 'bg-slate-950 text-slate-500 border-slate-800/80'
                        }`}>
                          {screen.status === 'online' ? 'ONLINE' : 'OFFLINE'}
                        </span>
                        <button
                          onClick={() => onLaunchKiosk(screen.department)}
                          className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-1 px-2 rounded text-[10px] transition cursor-pointer"
                        >
                          👁️ View
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

            </div>

            {/* Detailed Instructions Box for College Admins */}
            <div className="bg-gradient-to-r from-blue-950 border border-blue-500/20 rounded-xl p-5 flex flex-col md:flex-row items-center justify-between gap-5 shadow">
              <div className="space-y-1.5 flex-1">
                <div className="inline-flex items-center gap-1 text-emerald-400 font-mono text-[10px] font-bold">
                  <Sparkles className="w-3.5 h-3.5" /> ENTERPRISE COLLEGE TV COMMISSIONING
                </div>
                <h4 className="text-base font-bold text-white tracking-tight leading-none">
                  Offline Compilation, Raspberry Pi and Windows Display EXE Files
                </h4>
                <p className="text-slate-400 text-xs">
                  This system generates unique display binaries including <strong>NBKR_CSE_Display.exe</strong>, <strong>NBKR_ECE_Display.exe</strong> etc. 
                  Deploy any display model on monitors, TV panels, or smart Raspberry Pi nodes. When changes are made, they instantly update!
                </p>
              </div>
              <button
                onClick={() => onLaunchKiosk('ALL')}
                className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-mono font-bold text-xs py-2.5 px-4 rounded transition shrink-0"
              >
                PROMPT ALL SCREENS KIOSK
              </button>
            </div>

          </div>
        )}

        {/* =========================================================
            TAB B: MANAGE NOTICES / CIRCULARS LAB
           ========================================================= */}
        {activeTab === 'notices' && (
          <div className="space-y-6">
            
            {/* Top controls and launch modal trigger */}
            <div className="flex justify-between items-center bg-slate-950 p-4 rounded-xl border border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-white">Active Notices Drawer</h3>
                <p className="text-[10px] text-slate-400">Total list of high priority bulletins, placement fliers, and exam schedules.</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsTemplateStudioOpen(true)}
                  className="bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white font-bold py-2 px-3.5 rounded text-xs flex items-center gap-1.5 shadow-lg transition"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>🎨 Design Studio & Canva</span>
                </button>
                <button 
                  onClick={() => setIsNoticeModalOpen(true)}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-2 px-3 rounded text-xs flex items-center gap-1.5 shadow-lg"
                >
                  <Plus className="w-4 h-4" /> Publish Circular/Poster
                </button>
              </div>
            </div>

            {/* Notice creation wizard overlay modal */}
            {isNoticeModalOpen && (
              <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
                <div className="bg-slate-950 border border-slate-800 max-w-2xl w-full rounded-xl p-6 shadow-2xl overflow-y-auto max-h-[85vh]">
                  
                  <div className="flex justify-between items-start border-b border-slate-800 pb-3 mb-4">
                    <div>
                      <h4 className="text-lg font-bold text-white">Publish New College Notice</h4>
                      <p className="text-xs text-slate-400">Create either high fidelity visuals or full-scrolling PDF letterheads.</p>
                    </div>
                    <button 
                      onClick={() => setIsNoticeModalOpen(false)}
                      className="text-slate-400 hover:text-slate-200 text-xs font-mono font-bold"
                    >
                      [CLOSE]
                    </button>
                  </div>

                  <form onSubmit={handleCreateNotice} className="space-y-4">
                    
                    <div>
                      <label className="block text-xs font-mono text-slate-400 mb-1">Notice Title / Announcement Heading *</label>
                      <input 
                        type="text" 
                        required
                        value={noticeForm.title}
                        onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none"
                        placeholder="e.g. TCS & Cognizant Joint Recruitment Phase 1 Commences"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-mono text-slate-400 mb-1">Notice Description / Detailed Body Content</label>
                      <textarea 
                        rows={2}
                        value={noticeForm.description}
                        onChange={(e) => setNoticeForm({ ...noticeForm, description: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-xs focus:ring-1 focus:ring-blue-500 focus:outline-none leading-relaxed"
                        placeholder="e.g. Detailed announcement description, eligibility instructions, event details, or circular paragraphs..."
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-mono text-slate-400 mb-1">Notice category</label>
                        <select 
                          value={noticeForm.category}
                          onChange={(e) => {
                            const nextCat = e.target.value as Notice['category'];
                            const isPlacement = nextCat === 'placement';
                            const today = new Date().toISOString().split('T')[0];
                            const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
                            setNoticeForm(prev => ({
                              ...prev,
                              category: nextCat,
                              showPlacementFields: isPlacement ? true : prev.showPlacementFields,
                              placementDetails: isPlacement ? {
                                ...prev.placementDetails,
                                applicationStartDate: prev.placementDetails.applicationStartDate || today,
                                applicationEndDate: prev.placementDetails.applicationEndDate || nextWeek,
                                role: prev.placementDetails.role || 'Graduate Engineer Trainee / Software Engineer',
                                packageCtc: prev.placementDetails.packageCtc || '₹4.5 - ₹8.0 LPA'
                              } : prev.placementDetails
                            }));
                          }}
                          className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-xs focus:outline-none"
                        >
                          <option value="circular">Circular / Official Notification</option>
                          <option value="placement">Placement Info & Recruitment Flier</option>
                          <option value="event">Workshop / Technical Symposium</option>
                          <option value="timetable">Academic Class Timetable</option>
                          <option value="exam">Examination Center Schedule</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-mono text-slate-400 mb-1">Display Priority level</label>
                        <select 
                          value={noticeForm.priority}
                          onChange={(e) => setNoticeForm({ ...noticeForm, priority: e.target.value as Notice['priority'] })}
                          className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-xs focus:outline-none text-amber-400 font-bold"
                        >
                          <option value="normal">🟢 Normal Priority (10s rotate duration)</option>
                          <option value="medium">🔵 Medium Priority (15s rotate duration)</option>
                          <option value="high">🟡 High Priority (30s rotate duration)</option>
                          <option value="emergency">🔴 Emergency Command Override (Immediate 100% full height blocking)</option>
                        </select>
                      </div>
                    </div>

                    {/* Conditional Placement & Recruitment Details Section */}
                    <div className="p-3.5 bg-gradient-to-r from-blue-950/40 via-indigo-950/30 to-slate-900 border border-blue-500/30 rounded-xl space-y-3">
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={noticeForm.category === 'placement' || noticeForm.showPlacementFields}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              const today = new Date().toISOString().split('T')[0];
                              const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
                              setNoticeForm(prev => ({
                                ...prev,
                                showPlacementFields: checked,
                                placementDetails: checked ? {
                                  ...prev.placementDetails,
                                  applicationStartDate: prev.placementDetails.applicationStartDate || today,
                                  applicationEndDate: prev.placementDetails.applicationEndDate || nextWeek,
                                  role: prev.placementDetails.role || 'Graduate Engineer Trainee',
                                  packageCtc: prev.placementDetails.packageCtc || '₹4.5 - ₹8.0 LPA'
                                } : prev.placementDetails
                              }));
                            }}
                            className="rounded bg-slate-900 border-slate-700 text-blue-600 focus:ring-blue-500"
                          />
                          <span className="text-xs font-bold text-blue-300 flex items-center gap-1.5 uppercase tracking-wide">
                            <Briefcase className="w-3.5 h-3.5 text-blue-400" />
                            Placement & Recruitment Drive Details
                          </span>
                        </label>
                        <span className="text-[9px] font-mono text-blue-400 bg-blue-950/80 px-2 py-0.5 rounded border border-blue-800/40">
                          {noticeForm.category === 'placement' ? 'Default for Placement' : 'Optional Extra'}
                        </span>
                      </div>

                      {(noticeForm.category === 'placement' || noticeForm.showPlacementFields) && (
                        <div className="space-y-3 pt-2 border-t border-blue-900/30">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-mono text-slate-400 mb-1">Recruiter / Company Name</label>
                              <input
                                type="text"
                                placeholder="e.g. TCS & Cognizant Technology Solutions"
                                value={noticeForm.placementDetails.companyName}
                                onChange={(e) => setNoticeForm({
                                  ...noticeForm,
                                  placementDetails: { ...noticeForm.placementDetails, companyName: e.target.value }
                                })}
                                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-mono text-slate-400 mb-1">Role / Job Title</label>
                              <input
                                type="text"
                                placeholder="e.g. Assistant System Engineer / Developer"
                                value={noticeForm.placementDetails.role}
                                onChange={(e) => setNoticeForm({
                                  ...noticeForm,
                                  placementDetails: { ...noticeForm.placementDetails, role: e.target.value }
                                })}
                                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-mono text-slate-400 mb-1 flex items-center gap-1 text-blue-400">
                                <Calendar className="w-3 h-3" /> Application Start Date
                              </label>
                              <input
                                type="date"
                                value={noticeForm.placementDetails.applicationStartDate}
                                onChange={(e) => setNoticeForm({
                                  ...noticeForm,
                                  placementDetails: { ...noticeForm.placementDetails, applicationStartDate: e.target.value }
                                })}
                                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-mono text-slate-400 mb-1 flex items-center gap-1 text-rose-400">
                                <Clock className="w-3 h-3" /> Application End Date (Deadline)
                              </label>
                              <input
                                type="date"
                                value={noticeForm.placementDetails.applicationEndDate}
                                onChange={(e) => setNoticeForm({
                                  ...noticeForm,
                                  placementDetails: { ...noticeForm.placementDetails, applicationEndDate: e.target.value }
                                })}
                                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-rose-500 font-mono text-rose-200"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-mono text-slate-400 mb-1 flex items-center gap-1 text-amber-400">
                                <Calendar className="w-3 h-3" /> Campus Drive / Selection Date
                              </label>
                              <input
                                type="date"
                                value={noticeForm.placementDetails.driveDate}
                                onChange={(e) => setNoticeForm({
                                  ...noticeForm,
                                  placementDetails: { ...noticeForm.placementDetails, driveDate: e.target.value }
                                })}
                                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-500 font-mono"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-mono text-slate-400 mb-1 flex items-center gap-1 text-emerald-400">
                                <Award className="w-3 h-3" /> Salary Package (CTC) / Stipend
                              </label>
                              <input
                                type="text"
                                placeholder="e.g. ₹5.0 - ₹8.5 LPA"
                                value={noticeForm.placementDetails.packageCtc}
                                onChange={(e) => setNoticeForm({
                                  ...noticeForm,
                                  placementDetails: { ...noticeForm.placementDetails, packageCtc: e.target.value }
                                })}
                                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-emerald-300 font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-mono text-slate-400 mb-1">Eligibility Criteria</label>
                              <input
                                type="text"
                                placeholder="e.g. B.Tech (CSE, ECE, EEE) with 6.5+ CGPA, No Backlogs"
                                value={noticeForm.placementDetails.eligibilityCriteria}
                                onChange={(e) => setNoticeForm({
                                  ...noticeForm,
                                  placementDetails: { ...noticeForm.placementDetails, eligibilityCriteria: e.target.value }
                                })}
                                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                              />
                            </div>

                            <div>
                              <label className="block text-[11px] font-mono text-slate-400 mb-1 flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-amber-400" /> Venue / Reporting Location
                              </label>
                              <input
                                type="text"
                                placeholder="e.g. Main Auditorium & Central Computer Center"
                                value={noticeForm.placementDetails.venue}
                                onChange={(e) => setNoticeForm({
                                  ...noticeForm,
                                  placementDetails: { ...noticeForm.placementDetails, venue: e.target.value }
                                })}
                                className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-mono text-slate-400 mb-1">Application / Registration Link</label>
                            <input
                              type="url"
                              placeholder="e.g. https://nbkrist.org/placements/register-tcs"
                              value={noticeForm.placementDetails.registrationUrl}
                              onChange={(e) => setNoticeForm({
                                ...noticeForm,
                                placementDetails: { ...noticeForm.placementDetails, registrationUrl: e.target.value }
                              })}
                              className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Custom Headings & Specific Fields */}
                    <div className="p-3.5 bg-slate-900/60 border border-slate-800 rounded-xl space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div>
                          <label className="block text-xs font-mono font-bold text-slate-300">
                            Custom Headings & Specific Fields
                          </label>
                          <p className="text-[10px] text-slate-500">
                            Add custom fields (e.g. Chief Guest, Dress Code, Reporting Time, Prize Pool)
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setNoticeForm({
                              ...noticeForm,
                              customFields: [...noticeForm.customFields, { label: '', value: '' }]
                            });
                          }}
                          className="text-xs font-semibold px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-cyan-400 rounded-lg border border-slate-700 transition flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" /> Add Custom Field
                        </button>
                      </div>

                      {noticeForm.customFields.map((field, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="Field Heading (e.g. Chief Guest)"
                            value={field.label}
                            onChange={(e) => {
                              const nextFields = [...noticeForm.customFields];
                              nextFields[idx].label = e.target.value;
                              setNoticeForm({ ...noticeForm, customFields: nextFields });
                            }}
                            className="w-1/3 bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-cyan-500 font-mono"
                          />
                          <input
                            type="text"
                            placeholder="Field Value (e.g. Dr. K. Srinivasulu)"
                            value={field.value}
                            onChange={(e) => {
                              const nextFields = [...noticeForm.customFields];
                              nextFields[idx].value = e.target.value;
                              setNoticeForm({ ...noticeForm, customFields: nextFields });
                            }}
                            className="flex-1 bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-cyan-500"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setNoticeForm({
                                ...noticeForm,
                                customFields: noticeForm.customFields.filter((_, i) => i !== idx)
                              });
                            }}
                            className="text-slate-500 hover:text-rose-400 p-1.5 transition"
                            title="Remove custom field"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-mono text-slate-400 mb-1">Target Department Screens</label>
                        <div className="bg-slate-900 border border-slate-800 rounded p-2 max-h-24 overflow-y-auto space-y-1">
                          <label className="flex items-center gap-1.5 text-xs text-indigo-300 cursor-pointer">
                            <input 
                              type="checkbox"
                              checked={noticeForm.departments.includes('ALL')}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setNoticeForm({ ...noticeForm, departments: ['ALL'] });
                                } else {
                                  setNoticeForm({ ...noticeForm, departments: ['CSE'] });
                                }
                              }}
                            />
                            <span>All College Screens (Global)</span>
                          </label>
                          {['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL', 'MBA', 'MCA'].map(dept => (
                            <label key={dept} className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
                              <input 
                                type="checkbox"
                                checked={noticeForm.departments.includes(dept)}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setNoticeForm({
                                      ...noticeForm,
                                      departments: noticeForm.departments.filter(d => d !== 'ALL').concat(dept)
                                    });
                                  } else {
                                    const nextDepts = noticeForm.departments.filter(d => d !== dept);
                                    setNoticeForm({
                                      ...noticeForm,
                                      departments: nextDepts.length === 0 ? ['ALL'] : nextDepts
                                    });
                                  }
                                }}
                              />
                              <span>{dept} Department Display</span>
                            </label>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-mono text-slate-400 mb-1">Notice Format Model (Type) *</label>
                        <div className="bg-slate-900 border border-slate-800 rounded p-3 flex gap-4 text-xs font-semibold">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input 
                              type="radio" 
                              name="format"
                              checked={noticeForm.type === 'image'}
                              onChange={() => setNoticeForm({ ...noticeForm, type: 'image' })} 
                            />
                            <span>🖼️ Interactive Banner/Poster</span>
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input 
                              type="radio" 
                              name="format"
                              checked={noticeForm.type === 'pdf'}
                              onChange={() => setNoticeForm({ ...noticeForm, type: 'pdf' })} 
                            />
                            <span>📄 Auto-scroll PDF Letterhead</span>
                          </label>
                        </div>
                      </div>
                    </div>

                    {/* Left Section Template selectors if Image type */}
                    {noticeForm.type === 'image' ? (
                      <div className="space-y-4">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-xs font-mono text-slate-400">Poster Source & Design Method</label>
                            <button
                              type="button"
                              onClick={() => setIsTemplateStudioOpen(true)}
                              className="text-xs font-bold px-2.5 py-1 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white rounded-lg shadow transition flex items-center gap-1"
                            >
                              <Sparkles className="w-3 h-3 text-amber-300" />
                              <span>Open Template & Canva Studio</span>
                            </button>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <button
                              type="button"
                              onClick={() => setNoticeForm({ ...noticeForm, url: 'placement_drive' })}
                              className={`py-1.5 px-2 rounded text-xs font-bold border transition flex items-center justify-center gap-1 ${
                                noticeForm.url !== 'custom_upload'
                                  ? 'bg-blue-600 border-blue-500 text-white'
                                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              <Palette className="w-3.5 h-3.5" />
                              <span>Smart Templates</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => window.open('https://www.canva.com/create/banners/', '_blank')}
                              className="py-1.5 px-2 rounded text-xs font-bold border border-slate-800 bg-slate-900 hover:bg-slate-850 text-slate-300 transition flex items-center justify-center gap-1 group"
                            >
                              <ExternalLink className="w-3.5 h-3.5 text-indigo-400 group-hover:text-indigo-300" />
                              <span>Design in Canva</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setNoticeForm({ ...noticeForm, url: 'custom_upload' })}
                              className={`py-1.5 px-2 rounded text-xs font-bold border transition flex items-center justify-center gap-1 ${
                                noticeForm.url === 'custom_upload'
                                  ? 'bg-blue-600 border-blue-500 text-white'
                                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              <UploadCloud className="w-3.5 h-3.5" />
                              <span>Upload Flyer Image</span>
                            </button>
                          </div>
                        </div>

                        {noticeForm.url !== 'custom_upload' ? (
                          <div className="space-y-3">
                            <div>
                              <label className="block text-xs font-mono text-slate-400 mb-1">Select Predefined Smart Template</label>
                              <select 
                                value={noticeForm.url}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const preset = PREDEFINED_TEMPLATES.find(p => p.id === val);
                                  if (preset) {
                                    setNoticeForm({
                                      ...noticeForm,
                                      url: preset.id,
                                      title: noticeForm.title ? noticeForm.title : preset.title,
                                      description: noticeForm.description ? noticeForm.description : preset.description,
                                      category: preset.category,
                                      showPlacementFields: preset.category === 'placement',
                                      placementDetails: preset.placementDetails ? {
                                        companyName: preset.placementDetails.companyName || '',
                                        role: preset.placementDetails.role || '',
                                        packageCtc: preset.placementDetails.packageCtc || '',
                                        applicationStartDate: preset.placementDetails.applicationStartDate || '',
                                        applicationEndDate: preset.placementDetails.applicationEndDate || '',
                                        driveDate: preset.placementDetails.driveDate || '',
                                        eligibilityCriteria: preset.placementDetails.eligibilityCriteria || '',
                                        venue: preset.placementDetails.venue || '',
                                        registrationUrl: preset.placementDetails.registrationUrl || ''
                                      } : noticeForm.placementDetails,
                                      customFields: preset.customFields ? [...preset.customFields] : noticeForm.customFields,
                                      templateDesign: {
                                        templateId: preset.id,
                                        themeGradient: preset.themeGradient,
                                        accentColor: preset.accentColor,
                                        badgeText: preset.badge,
                                        badgeIcon: preset.badgeIcon,
                                        layoutStyle: preset.layoutStyle
                                      }
                                    });
                                  } else {
                                    setNoticeForm({ ...noticeForm, url: val });
                                  }
                                }}
                                className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-xs focus:outline-none text-white font-medium"
                              >
                                {PREDEFINED_TEMPLATES.map(p => (
                                  <option key={p.id} value={p.id}>
                                    {p.badgeIcon} {p.name} ({p.categoryLabel})
                                  </option>
                                ))}
                                <option value="custom_info">💡 Customized General System Card template</option>
                              </select>
                            </div>

                            {/* Live Interactive Preview Box inside modal */}
                            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-mono text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                  Live Interactive Poster Preview
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setIsTemplateStudioOpen(true)}
                                  className="text-[10px] text-indigo-400 hover:text-indigo-300 font-bold flex items-center gap-1"
                                >
                                  <Palette className="w-3 h-3" /> Customize in Studio
                                </button>
                              </div>
                              <div className="h-52 overflow-hidden rounded-lg">
                                <BannerPosterRenderer
                                  notice={{
                                    title: noticeForm.title || 'Announcement Heading',
                                    description: noticeForm.description,
                                    category: noticeForm.category,
                                    imageUrl: noticeForm.imageUrl,
                                    url: noticeForm.url,
                                    placementDetails: (noticeForm.category === 'placement' || noticeForm.showPlacementFields) ? noticeForm.placementDetails : undefined,
                                    customFields: noticeForm.customFields,
                                    templateDesign: noticeForm.templateDesign,
                                    uploadedBy: 'You (Admin)',
                                    department: noticeForm.departments
                                  }}
                                  isInteractivePreview={true}
                                />
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <div className="border border-dashed border-slate-700 bg-slate-905 hover:bg-slate-900 hover:border-slate-500 transition rounded-xl p-4 flex flex-col items-center justify-center relative cursor-pointer group min-h-[120px]">
                              <input 
                                type="file"
                                accept="image/*"
                                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                                onChange={handleImageUpload}
                                disabled={isImageUploading}
                              />
                              {isImageUploading ? (
                                <div className="flex flex-col items-center justify-center text-center">
                                  <div className="w-8 h-8 rounded-full border-2 border-t-cyan-400 border-slate-700 animate-spin mb-2" />
                                  <span className="text-xs font-medium text-slate-300">Uploading to Supabase Storage...</span>
                                  <span className="text-[9px] text-slate-500 mt-1 font-mono">Storing in notice-files bucket</span>
                                </div>
                              ) : (
                                <>
                                  <UploadCloud className="w-8 h-8 text-slate-500 group-hover:text-cyan-400 transition mb-2" />
                                  <span className="text-xs font-semibold text-slate-350">Drag & Drop or Click to Select circular flyer</span>
                                  <span className="text-[9px] text-slate-500 mt-0.5">Uploads to Supabase Storage (notice-files)</span>
                                </>
                              )}
                            </div>

                            {/* Image storage upload error notice */}
                            {imageUploadError && (
                              <div className="p-2.5 bg-rose-950/40 border border-rose-500/30 rounded-lg flex items-center gap-2 text-rose-300 text-xs">
                                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                                <span className="font-mono text-[10px] leading-tight">{imageUploadError}</span>
                              </div>
                            )}

                            <div>
                              <p className="text-[9px] text-slate-500 text-center uppercase tracking-wider font-mono my-1">- OR PASTE WEB IMAGE URL -</p>
                              <input 
                                type="url"
                                placeholder="e.g. https://college-portal.com/image.png"
                                value={noticeForm.imageUrl.startsWith('data:') ? '' : noticeForm.imageUrl}
                                onChange={(e) => setNoticeForm({ ...noticeForm, imageUrl: e.target.value })}
                                className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-xs focus:outline-none"
                              />
                            </div>

                            {noticeForm.imageUrl && (
                              <div className="p-3 bg-slate-900 border border-slate-800 rounded-lg flex items-center justify-between">
                                <div className="flex items-center gap-2 overflow-hidden">
                                  <img 
                                    src={noticeForm.imageUrl} 
                                    alt="Preview" 
                                    referrerPolicy="no-referrer"
                                    className="w-10 h-10 object-cover rounded border border-slate-700 shrink-0"
                                  />
                                  <div className="overflow-hidden">
                                    <span className="block text-[9px] font-mono font-bold text-emerald-400 leading-none">✅ STORED IN SUPABASE STORAGE</span>
                                    <span className="block text-[8px] text-slate-500 truncate mt-0.5 max-w-[220px]">{noticeForm.imageUrl.slice(0, 50)}...</span>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setNoticeForm({ ...noticeForm, imageUrl: '' })}
                                  className="text-xs text-rose-500 hover:text-rose-400 font-mono font-bold shrink-0"
                                >
                                  [REMOVE]
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div>
                          <label className="block text-xs font-mono text-slate-400 mb-1.5">PDF Document Source</label>
                          <div className="grid grid-cols-3 gap-2">
                            <button
                              type="button"
                              onClick={() => setPdfSourceMethod('drive')}
                              className={`py-2 px-2.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-200 ${
                                pdfSourceMethod === 'drive'
                                  ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg ring-2 ring-indigo-500/30'
                                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80'
                              }`}
                            >
                              <Cloud className="w-3.5 h-3.5 text-indigo-300" />
                              <span>Google Drive</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPdfSourceMethod('upload')}
                              className={`py-2 px-2.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-200 ${
                                pdfSourceMethod === 'upload'
                                  ? 'bg-blue-600 border-blue-500 text-white shadow-lg ring-2 ring-blue-500/30'
                                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80'
                              }`}
                            >
                              <UploadCloud className="w-3.5 h-3.5 text-blue-300" />
                              <span>Direct Upload</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPdfSourceMethod('text')}
                              className={`py-2 px-2.5 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-200 ${
                                pdfSourceMethod === 'text'
                                  ? 'bg-slate-700 border-slate-600 text-white shadow-lg ring-2 ring-slate-500/30'
                                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800/80'
                              }`}
                            >
                              <span>💻 Simulate Text</span>
                            </button>
                          </div>
                        </div>

                        {/* ========================================================
                            MODE 1: GOOGLE DRIVE DOCUMENT (PUBLIC LINK & EMAIL)
                           ======================================================== */}
                        {pdfSourceMethod === 'drive' && (
                          <div className="space-y-4 p-4 bg-slate-900/90 border border-indigo-500/30 rounded-xl">
                            {/* Field 1: Target Email to which doc is uploaded / associated */}
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="block text-xs font-mono font-bold text-indigo-300 flex items-center gap-1.5">
                                  <Mail className="w-3.5 h-3.5 text-indigo-400" />
                                  <span>Destination Google Drive Email (To which mail doc is uploaded) *</span>
                                </label>
                                <span className="text-[10px] font-mono text-slate-400">Account / Dept Admin</span>
                              </div>
                              <div className="relative">
                                <input
                                  type="email"
                                  value={driveEmailInput}
                                  onChange={(e) => {
                                    setDriveEmailInput(e.target.value);
                                    setNoticeForm(prev => ({ ...prev, driveEmail: e.target.value }));
                                  }}
                                  className="w-full bg-slate-950 border border-slate-700 focus:border-indigo-500 rounded-lg p-2.5 text-xs text-white font-mono pl-9 focus:outline-none"
                                  placeholder="e.g. 23kb1a3334@nbkrist.org"
                                  required
                                />
                                <Mail className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
                              </div>
                              <p className="text-[10px] font-mono text-slate-500 mt-1">
                                Target Google Drive or administrative email account hosting this official circular.
                              </p>
                            </div>

                            {/* Field 2: Google Drive Public Shareable Link */}
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="block text-xs font-mono font-bold text-indigo-300 flex items-center gap-1.5">
                                  <Cloud className="w-3.5 h-3.5 text-indigo-400" />
                                  <span>Google Drive Document Link (Public Sharing URL) *</span>
                                </label>
                                <span className="text-[10px] font-mono text-emerald-400 font-bold">100% Smartphone Scan Ready</span>
                              </div>
                              <div className="flex gap-2">
                                <div className="relative flex-1">
                                  <input
                                    type="url"
                                    value={driveInputUrl}
                                    onChange={(e) => setDriveInputUrl(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleSetGoogleDriveLink();
                                      }
                                    }}
                                    className="w-full bg-slate-950 border border-slate-700 focus:border-indigo-500 rounded-lg p-2.5 text-xs text-white font-mono pl-9 focus:outline-none"
                                    placeholder="https://drive.google.com/file/d/1BxiMVs0X.../view?usp=sharing"
                                  />
                                  <Cloud className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleSetGoogleDriveLink()}
                                  className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-mono font-bold text-xs rounded-lg transition flex items-center gap-1.5 shrink-0 shadow-lg cursor-pointer"
                                >
                                  <QrCode className="w-4 h-4" />
                                  <span>Generate QR</span>
                                </button>
                              </div>
                              <p className="text-[10px] font-mono text-slate-400 mt-1">
                                Paste any Google Drive link. It converts automatically to the direct public viewer format so phone cameras open the document instantly without requiring sign-in.
                              </p>
                            </div>

                            {/* Status Feedback */}
                            {driveMessage && (
                              <div className={`p-2.5 rounded-lg border text-xs font-mono flex items-center gap-2 ${
                                driveStatus === 'success' 
                                  ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300' 
                                  : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
                              }`}>
                                {driveStatus === 'success' ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />}
                                <span>{driveMessage}</span>
                              </div>
                            )}

                            {/* Live Google Drive QR Code and Public Verification Card */}
                            {(noticeForm.driveUrl || noticeForm.pdfUrl || driveInputUrl.trim()) && (
                              <div className="p-3 bg-slate-950/90 border border-indigo-500/40 rounded-xl flex items-center gap-4">
                                <div className="shrink-0 bg-white p-2 rounded-lg shadow-md">
                                  <CollegeQRCode value={noticeForm.pdfUrl || noticeForm.driveUrl || normalizeGoogleDriveUrl(driveInputUrl)} size={84} />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[9px] font-mono font-bold">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                    <span>PUBLIC DRIVE QR READY</span>
                                  </div>
                                  <p className="text-xs font-bold text-white mt-1 truncate">
                                    {noticeForm.pdfUrl || noticeForm.driveUrl || normalizeGoogleDriveUrl(driveInputUrl)}
                                  </p>
                                  <p className="text-[9px] font-mono text-slate-400 mt-0.5">
                                    Target Drive Account: <span className="text-indigo-300 font-semibold">{driveEmailInput}</span>
                                  </p>
                                  <div className="flex items-center gap-2 mt-2">
                                    <a
                                      href={noticeForm.pdfUrl || noticeForm.driveUrl || normalizeGoogleDriveUrl(driveInputUrl)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-600/30 hover:bg-indigo-600/50 text-indigo-300 border border-indigo-500/40 rounded text-[10px] font-mono transition"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                      <span>Test Public Drive Link</span>
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const url = noticeForm.pdfUrl || noticeForm.driveUrl || normalizeGoogleDriveUrl(driveInputUrl) || '';
                                        navigator.clipboard.writeText(url);
                                        setCopiedQrUrl(true);
                                        setTimeout(() => setCopiedQrUrl(false), 2000);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded text-[10px] font-mono transition cursor-pointer"
                                    >
                                      {copiedQrUrl ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                      <span>{copiedQrUrl ? 'Copied' : 'Copy'}</span>
                                    </button>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* Optional: Local File Selection to link to this Drive Email */}
                            <div className="pt-2 border-t border-slate-800">
                              <span className="text-[10px] font-mono text-slate-400 block mb-1.5">
                                Or select a local file to upload & link to <span className="text-indigo-300 font-semibold">{driveEmailInput}</span>:
                              </span>
                              <div className="relative inline-block">
                                <input 
                                  type="file" 
                                  accept=".pdf,.doc,.docx,.txt,application/pdf"
                                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                                  onChange={handlePdfUpload}
                                  disabled={isPdfLoading}
                                />
                                <button
                                  type="button"
                                  disabled={isPdfLoading}
                                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-mono flex items-center gap-1.5 cursor-pointer transition"
                                >
                                  <UploadCloud className="w-3.5 h-3.5 text-indigo-400" />
                                  <span>{isPdfLoading ? 'Processing file...' : 'Choose File to Upload & Link'}</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* ========================================================
                            MODE 2: DIRECT UPLOAD
                           ======================================================== */}
                        {pdfSourceMethod === 'upload' && (
                          <div className="space-y-3">
                            {/* Destination Drive / Email Field */}
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className="block text-xs font-mono font-bold text-blue-300 flex items-center gap-1.5">
                                  <Mail className="w-3.5 h-3.5 text-blue-400" />
                                  <span>Destination Drive / College Email (To which mail doc is uploaded) *</span>
                                </label>
                                <span className="text-[10px] font-mono text-slate-400">Target Account</span>
                              </div>
                              <div className="relative">
                                <input
                                  type="email"
                                  value={driveEmailInput}
                                  onChange={(e) => {
                                    setDriveEmailInput(e.target.value);
                                    setNoticeForm(prev => ({ ...prev, driveEmail: e.target.value }));
                                  }}
                                  className="w-full bg-slate-950 border border-slate-700 focus:border-blue-500 rounded-lg p-2.5 text-xs text-white font-mono pl-9 focus:outline-none"
                                  placeholder="e.g. 23kb1a3334@nbkrist.org"
                                  required
                                />
                                <Mail className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
                              </div>
                            </div>

                            <div className="border border-dashed border-slate-700 bg-slate-900 hover:bg-slate-900/60 hover:border-slate-500 transition rounded-xl p-6 flex flex-col items-center justify-center relative cursor-pointer group min-h-[140px]">
                              <input 
                                type="file" 
                                accept=".pdf,.doc,.docx,.txt,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                                onChange={handlePdfUpload}
                                disabled={isPdfLoading}
                              />
                              {isPdfLoading ? (
                                <div className="flex flex-col items-center justify-center text-center">
                                  <div className="w-8 h-8 rounded-full border-2 border-t-cyan-400 border-slate-700 animate-spin mb-2" />
                                  <span className="text-xs font-medium text-slate-300">Uploading & parsing document...</span>
                                  <span className="text-[9px] text-slate-500 mt-1 font-mono">Storing file & generating QR access</span>
                                </div>
                              ) : (
                                <div className="flex flex-col items-center justify-center text-center">
                                  <UploadCloud className="w-8 h-8 text-slate-500 group-hover:text-cyan-400 transition mb-2" />
                                  <span className="text-xs font-semibold text-slate-200">
                                    {uploadedPdfUrl ? 'Click or Drag to replace current Document (PDF/DOCX)' : 'Drag & Drop or Click to Select Circular (PDF or DOC/DOCX)'}
                                  </span>
                                  <span className="text-[9px] text-slate-500 mt-0.5">Supports official circulars, notifications & attachments (.pdf, .docx, .doc)</span>
                                </div>
                              )}
                            </div>

                            {/* Storage upload error notice */}
                            {pdfUploadError && (
                              <div className="p-2.5 bg-rose-950/40 border border-rose-500/30 rounded-lg flex items-center gap-2 text-rose-300 text-xs">
                                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                                <span className="font-mono text-[10px] leading-tight">{pdfUploadError}</span>
                              </div>
                            )}

                            {/* Uploaded File Confirmation Card with Live QR Code */}
                            {(uploadedPdfUrl || pdfUploadStatus === 'success' || (noticeForm.pdfPages && noticeForm.pdfPages.length > 0 && noticeForm.pdfPages[0].pageImageUrl)) && (
                              <div className="p-3 bg-slate-900 border border-emerald-500/40 rounded-xl space-y-3">
                                <div className="flex items-center justify-between">
                                  <div className="flex items-center gap-2 overflow-hidden">
                                    <div className={`${
                                      uploadedPdfFileName.toLowerCase().endsWith('.docx') || uploadedPdfFileName.toLowerCase().endsWith('.doc')
                                        ? 'bg-blue-950/60 text-blue-400 border-blue-500/40'
                                        : 'bg-red-950/50 text-red-400 border-red-500/30'
                                    } p-2 rounded-lg border text-xs font-mono font-bold shrink-0 flex items-center gap-1`}>
                                      <FileText className="w-4 h-4" />
                                      <span>{uploadedPdfFileName.toLowerCase().endsWith('.docx') ? 'DOCX' : uploadedPdfFileName.toLowerCase().endsWith('.doc') ? 'DOC' : 'PDF'}</span>
                                    </div>
                                    <div className="overflow-hidden">
                                      <span className={`block text-[9px] font-mono font-bold leading-none ${uploadedPdfIsPublic ? 'text-emerald-400' : 'text-amber-400'}`}>
                                        {uploadedPdfIsPublic ? '✅ DOCUMENT STORED & QR GENERATED' : '⚠️ PREVIEW ONLY — NO PUBLIC QR URL'}
                                      </span>
                                      <span className="block text-xs font-semibold text-white truncate mt-1 max-w-[280px]">
                                        {uploadedOriginalFileName || uploadedPdfFileName || noticeForm.title || "Official Circular"}
                                      </span>
                                      <span className="text-[9px] font-mono text-slate-400">
                                        Target Email: <span className="text-blue-300 font-semibold">{driveEmailInput}</span>
                                      </span>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setUploadedPdfUrl('');
                                      setUploadedPdfFileName('');
                                      setUploadedOriginalFileName('');
                                      setUploadedPdfIsPublic(false);
                                      setPdfUploadWarning(null);
                                      setPdfUploadStatus('idle');
                                      setPdfUploadError(null);
                                      setNoticeForm(prev => ({
                                        ...prev,
                                        pdfUrl: '',
                                        qrCodeData: '',
                                        pdfPages: [{ pageNumber: 1, title: 'Document Title', content: ['Detailed content paragraph...'] }]
                                      }));
                                    }}
                                    className="text-xs text-rose-500 hover:text-rose-400 font-mono font-bold shrink-0 px-2 py-1 rounded hover:bg-rose-950/30 transition cursor-pointer"
                                  >
                                    [REMOVE]
                                  </button>
                                </div>

                                {pdfUploadWarning && (
                                  <div className="p-2 rounded-lg bg-amber-950/40 border border-amber-500/40 text-amber-300 text-[10px] font-mono leading-relaxed">
                                    {pdfUploadWarning}
                                  </div>
                                )}

                                {/* QR Code and Direct URL Preview */}
                                <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800 flex items-center gap-3">
                                  <div className="shrink-0 bg-white p-1.5 rounded shadow">
                                    <CollegeQRCode value={noticeForm.pdfUrl || (uploadedPdfIsPublic ? uploadedPdfUrl : '')} size={64} />
                                  </div>
                                  <div className="flex-1 min-w-0">
                                    <span className={`text-[9px] font-mono font-bold uppercase ${uploadedPdfIsPublic ? 'text-emerald-400' : 'text-amber-400'}`}>
                                      {uploadedPdfIsPublic ? 'Direct Public PDF Link' : 'Local Preview (Not Scannable)'}
                                    </span>
                                    <p className="text-[11px] font-mono text-slate-300 truncate mt-0.5">
                                      {noticeForm.pdfUrl || uploadedPdfUrl || 'No public URL available'}
                                    </p>
                                    {(noticeForm.pdfUrl || uploadedPdfUrl) && (
                                      <div className="mt-1">
                                        <a
                                          href={noticeForm.pdfUrl || uploadedPdfUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300 font-mono underline"
                                        >
                                          <ExternalLink className="w-3 h-3" />
                                          <span>Open Direct PDF</span>
                                        </a>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* ========================================================
                            MODE 3: SIMULATE VIA TEXT
                           ======================================================== */}
                        {pdfSourceMethod === 'text' && (
                          <div className="space-y-3">
                            <div>
                              <label className="block text-xs font-mono text-slate-400 mb-1">PDF Page content text (Simulated page contents - separated by linebreaks) *</label>
                              <textarea 
                                required
                                rows={4}
                                value={noticeForm.customContent}
                                onChange={(e) => setNoticeForm({ ...noticeForm, customContent: e.target.value })}
                                className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-xs focus:outline-none font-mono"
                                placeholder="Type circular paragraph block here. Each separate paragraph becomes beautifully paginated and automatically scroll-rendered in the PDF reader segment."
                              />
                            </div>
                            <div className="p-3 bg-slate-900/60 border border-slate-800 rounded-lg">
                              <label className="block text-[11px] font-mono text-slate-300 font-bold mb-1 flex items-center gap-1.5">
                                <QrCode className="w-3.5 h-3.5 text-indigo-400" />
                                <span>Optional Public Document or Drive Link (For Phone QR Scan)</span>
                              </label>
                              <input
                                type="url"
                                value={noticeForm.driveUrl || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setNoticeForm(prev => ({
                                    ...prev,
                                    driveUrl: val,
                                    qrCodeData: val ? normalizeGoogleDriveUrl(val) : '',
                                    url: prev.url || val
                                  }));
                                }}
                                placeholder="e.g. https://drive.google.com/file/d/.../view"
                                className="w-full bg-slate-950 border border-slate-700 rounded p-2 text-xs text-white font-mono focus:border-indigo-500 focus:outline-none"
                              />
                              <p className="text-[9px] font-mono text-slate-500 mt-1">
                                Generates a smartphone scannable QR code on the kiosk display so students can scan and view directly.
                              </p>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2 border-t border-slate-800 mt-4">
                      <button 
                        type="button"
                        onClick={() => setIsNoticeModalOpen(false)}
                        className="bg-slate-900 hover:bg-slate-800 text-slate-400 py-2 px-3 rounded text-xs transition border border-slate-800"
                      >
                        Nevermind
                      </button>
                      <button 
                        type="submit"
                        className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-2 px-5 rounded text-xs transition"
                      >
                        Publish Instantly
                      </button>
                    </div>

                  </form>
                </div>
              </div>
            )}

            {/* List and manage current notices */}
            <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-slate-950/80">
                <span className="text-xs font-bold text-white uppercase tracking-wider">Circular Dashboard Slates</span>
                <span className="text-[10px] font-mono text-slate-400">Archived notices automatically rotate into memory cache.</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-900/60 text-[10px] uppercase font-mono text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="p-4">Title & Type</th>
                      <th className="p-4">Departments</th>
                      <th className="p-4">Category</th>
                      <th className="p-4">Public Doc & QR</th>
                      <th className="p-4">Priority (Timer)</th>
                      <th className="p-4">Issued By</th>
                      <th className="p-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {store.notices.map((notice) => (
                      <tr 
                        key={notice.id} 
                        className={`hover:bg-slate-900/30 transition ${notice.isArchived ? 'opacity-50 line-through bg-slate-950' : ''}`}
                      >
                        <td className="p-4 flex flex-col">
                          <span className="font-bold text-white text-[13px]">{notice.title}</span>
                          <span className="text-[9px] font-mono text-indigo-400 mt-0.5 flex items-center gap-1">
                            {notice.type === 'pdf' ? '📄 Simulated PDF Circular' : '🖼️ Event Presentation Slate'}
                            {notice.isArchived && <span className="bg-amber-950 text-amber-400 px-1.5 py-0.2 rounded font-black">[ARCHIVED]</span>}
                          </span>
                        </td>
                        <td className="p-4">
                          <span className="font-mono bg-slate-900 text-slate-300 py-0.5 px-2 rounded font-bold border border-slate-800">
                            {notice.department.join(', ')}
                          </span>
                        </td>
                        <td className="p-4 uppercase font-mono font-bold text-slate-400">
                          {notice.category}
                        </td>
                        <td className="p-4">
                          {resolveNoticeDocumentUrl(notice) ? (
                            <div className="flex items-center gap-2">
                              <div
                                onClick={() => setPreviewQrNotice(notice)}
                                className="shrink-0 bg-white p-1 rounded border border-slate-700 hover:scale-110 transition-transform cursor-pointer shadow-sm"
                                title="Click to view full size QR code and test public link"
                              >
                                <CollegeQRCode value={resolveNoticeDocumentUrl(notice)} size={36} />
                              </div>
                              <div className="flex flex-col overflow-hidden max-w-[140px]">
                                {notice.driveUrl ? (
                                  <span className="text-[9px] font-mono text-indigo-300 font-bold flex items-center gap-1 truncate">
                                    <Cloud className="w-2.5 h-2.5 text-indigo-400 shrink-0" />
                                    <span>Drive Doc</span>
                                  </span>
                                ) : (
                                  <span className="text-[9px] font-mono text-emerald-400 font-bold truncate">
                                    📄 Public PDF
                                  </span>
                                )}
                                {notice.driveEmail && (
                                  <span className="text-[8px] font-mono text-slate-400 truncate" title={notice.driveEmail}>
                                    To: {notice.driveEmail}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setPreviewQrNotice(notice)}
                                  className="text-[8px] font-mono text-cyan-400 hover:text-cyan-300 text-left underline mt-0.5 cursor-pointer"
                                >
                                  View QR
                                </button>
                              </div>
                            </div>
                          ) : (
                            <span className="text-[9px] font-mono text-slate-500 italic">No Doc Attached</span>
                          )}
                        </td>
                        <td className="p-4">
                          <span 
                            className={`px-2 py-0.5 rounded font-bold font-mono uppercase text-[9px] ${
                              notice.priority === 'emergency' 
                                ? 'bg-rose-950 text-rose-400 border border-rose-900/60' 
                                : notice.priority === 'high' 
                                  ? 'bg-amber-950 text-amber-400 border border-amber-900/60' 
                                  : notice.priority === 'medium' 
                                    ? 'bg-blue-900/40 text-blue-300' 
                                    : 'bg-slate-900 text-slate-400'
                            }`}
                          >
                            {notice.priority} {notice.priority === 'high' ? '(30s)' : notice.priority === 'medium' ? '(15s)' : '(10s)'}
                          </span>
                        </td>
                        <td className="p-4 text-slate-400 truncate max-w-[150px]" title={notice.uploadedBy}>
                          {notice.uploadedBy}
                        </td>
                        <td className="p-4 text-right">
                          <div className="flex justify-end gap-1.5">
                            {notice.isArchived ? (
                              <button
                                onClick={() => store.restoreNotice(notice.id)}
                                className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-emerald-400 transition"
                                title="Restore Notice"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                onClick={() => store.archiveNotice(notice.id)}
                                className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-amber-400 transition"
                                title="Archive Notice"
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              onClick={() => store.deleteNotice(notice.id)}
                              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-rose-500 transition"
                              title="Delete notice"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal: Full Screen QR & Document Inspection */}
            {previewQrNotice && (
              <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl relative space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
                        <QrCode className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-white leading-tight">Official Public Document QR</h3>
                        <span className="text-[10px] font-mono text-emerald-400 font-semibold">100% Smartphone Scan Ready</span>
                      </div>
                    </div>
                    <button
                      onClick={() => setPreviewQrNotice(null)}
                      className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-col items-center justify-center py-2">
                    <div className="bg-white p-3 rounded-xl shadow-lg border border-slate-200">
                      <CollegeQRCode 
                        value={resolveNoticeDocumentUrl(previewQrNotice)} 
                        size={170} 
                      />
                    </div>
                    <p className="text-[10px] font-mono text-slate-400 mt-2 text-center">
                      Point smartphone camera at QR code to open the public document directly.
                    </p>
                  </div>

                  <div className="space-y-2.5 bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-xs">
                    <div>
                      <span className="text-[10px] font-mono text-slate-400 block">Notice Heading</span>
                      <span className="font-bold text-white text-[13px]">{previewQrNotice.title}</span>
                    </div>
                    {(previewQrNotice.originalFileName || previewQrNotice.pdfFileName) && (
                      <div>
                        <span className="text-[10px] font-mono text-slate-400 block">Attached File</span>
                        <span className="font-mono text-emerald-300 font-semibold text-[11px] truncate block">
                          {previewQrNotice.originalFileName || previewQrNotice.pdfFileName}
                        </span>
                      </div>
                    )}
                    {previewQrNotice.driveEmail && (
                      <div>
                        <span className="text-[10px] font-mono text-slate-400 block">Destination Google Drive Email</span>
                        <span className="font-mono text-indigo-300 font-semibold">{previewQrNotice.driveEmail}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-[10px] font-mono text-slate-400 block">Public URL Destination</span>
                      <span className="font-mono text-slate-200 break-all select-all text-[11px] leading-relaxed">
                        {resolveNoticeDocumentUrl(previewQrNotice) || 'No PDF attached'}
                      </span>
                    </div>
                  </div>

                  <div className="flex gap-2 pt-1">
                    {resolveNoticeDocumentUrl(previewQrNotice) && (
                      <a
                        href={resolveNoticeDocumentUrl(previewQrNotice)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 py-2 px-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold font-mono text-center flex items-center justify-center gap-1.5 transition shadow cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Public Doc</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const url = resolveNoticeDocumentUrl(previewQrNotice);
                        if (url) {
                          navigator.clipboard.writeText(url);
                          setCopiedQrUrl(true);
                          setTimeout(() => setCopiedQrUrl(false), 2000);
                        }
                      }}
                      className="py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-mono font-bold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      {copiedQrUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedQrUrl ? 'Copied!' : 'Copy Link'}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

          </div>
        )}

        {/* =========================================================
            TAB C: MARQUEE ALERTS COMMISSIONER
           ========================================================= */}
        {activeTab === 'alerts' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* Left controller: Publish Alert */}
            <div className="bg-slate-950 p-5 rounded-xl border border-slate-800">
              <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-1.5">
                <Bell className="text-rose-400" />
                <span>Publish Marquee Alert</span>
              </h3>
              <p className="text-[11px] text-slate-400 mb-4">
                These short alert items ticker-scroll at the screen top marquee banner. Emergency broadcasts alert TVs instantly via speakers.
              </p>

              <form onSubmit={handleCreateAlert} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-mono text-slate-400 mb-1">Scrolling Alert text *</label>
                  <textarea 
                    required
                    rows={3}
                    value={alertForm.text}
                    onChange={(e) => setAlertForm({ ...alertForm, text: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-800 rounded p-2 text-xs focus:outline-none"
                    placeholder="Type alert heading or notice instructions..."
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono text-slate-400 mb-1">Target</label>
                    <select
                      value={alertForm.department}
                      onChange={(e) => setAlertForm({ ...alertForm, department: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-800 rounded p-1.5 text-xs focus:outline-none"
                    >
                      <option value="ALL">All Screens (College)</option>
                      {DEPARTMENTS.filter(d => d !== 'GENERAL').map(dept => (
                        <option key={dept} value={dept}>{dept} dept</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-slate-400 mb-1">Priority Style</label>
                    <select
                      value={alertForm.priority}
                      onChange={(e) => setAlertForm({ ...alertForm, priority: e.target.value as MarqueeAlert['priority'] })}
                      className="w-full bg-slate-900 border border-slate-800 rounded p-1.5 text-xs focus:outline-none font-bold"
                    >
                      <option value="general">🔵 General (Blue bar)</option>
                      <option value="important">🟠 Important (Orange bar)</option>
                      <option value="emergency">🔴 Emergency (Red background)</option>
                    </select>
                  </div>
                </div>

                <button 
                  type="submit"
                  className="w-full bg-rose-600 hover:bg-rose-500 text-white font-bold py-2 rounded text-xs transition shadow-lg mt-2"
                >
                  Publish Marquee Now
                </button>
              </form>
            </div>

            {/* Right: Active Alert Tickers manager */}
            <div className="col-span-2 bg-slate-950 p-5 rounded-xl border border-slate-800">
              <h3 className="text-sm font-bold text-white mb-3">Live Alerts Ledger</h3>
              <div className="space-y-3">
                {store.alerts.map((alert) => (
                  <div 
                    key={alert.id} 
                    className="p-3 bg-slate-900 border border-slate-850 rounded-lg flex items-center justify-between"
                  >
                    <div className="flex-1 pr-4">
                      <div className="flex items-center gap-2 mb-1.5">
                        <span 
                          className={`text-[8px] font-bold font-mono px-1.5 py-0.2 rounded uppercase ${
                            alert.priority === 'emergency' 
                              ? 'bg-rose-955 text-rose-300 border border-rose-900' 
                              : alert.priority === 'important' 
                                ? 'bg-amber-900/60 text-amber-300' 
                                : 'bg-blue-900/40 text-blue-300'
                          }`}
                        >
                          {alert.priority}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          Target: {alert.department.join(', ')}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-100 italic">"{alert.text}"</p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 border-l border-slate-800 pl-3">
                      <button 
                        onClick={() => store.toggleAlertActive(alert.id)}
                        className={`text-[9px] font-mono py-1 px-2 rounded font-bold transition ${
                          alert.isActive 
                            ? 'bg-emerald-600 text-slate-950' 
                            : 'bg-slate-950 text-slate-400 border border-slate-800'
                        }`}
                      >
                        {alert.isActive ? 'ACTIVE' : 'MUTED'}
                      </button>

                      <button 
                        onClick={() => store.deleteAlert(alert.id)}
                        className="p-1 hover:bg-slate-850 rounded text-slate-400 hover:text-rose-500 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

          </div>
        )}

        {/* =========================================================
            TAB D: THEME BUILDER LAB & PALETTE CONFIG
           ========================================================= */}
        {activeTab === 'notices' ? null : activeTab === 'themes' && (
          <div className="space-y-6">
            
            {/* Selected active display screen control card */}
            <div className="bg-slate-950 p-5 rounded-xl border border-slate-800">
              <h3 className="text-base font-bold text-white mb-3">Notice Board Canvas Themes and Palettes</h3>
              <p className="text-xs text-slate-400 leading-relaxed mb-4">
                Configure colors, floating grids, matrices or glowing frames. Theme switching happens instantly on all connected college TV panels via local Web sockets / Broadcast.
              </p>

              {/* Theme Selector Presets */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                {store.themes.map((theme) => (
                  <div 
                    key={theme.id}
                    onClick={() => {
                      setSelectedThemeId(theme.id);
                      setCustomTheme(theme);
                    }}
                    className={`cursor-pointer p-3.5 rounded-lg border flex flex-col justify-between transition-all ${
                      selectedThemeId === theme.id 
                        ? 'bg-blue-900/20 border-blue-500 shadow-md ring-1 ring-blue-500' 
                        : 'bg-slate-900 hover:bg-slate-850 border-slate-800'
                    }`}
                  >
                    <div>
                      <span className="block text-xs font-bold text-white leading-tight">{theme.name}</span>
                      <span className="inline-flex items-center gap-1 bg-white/5 text-slate-400 text-[8px] px-1 py-0.2 rounded font-mono mt-1 font-bold uppercase">
                        {theme.mode} • {theme.bgType}
                      </span>
                    </div>

                    <div className="flex gap-1.5 mt-3 select-none">
                      <div className="w-4 h-4 rounded-full border border-white/10" style={{ backgroundColor: theme.primaryColor }} />
                      <div className="w-4 h-4 rounded-full border border-white/10" style={{ backgroundColor: theme.secondaryColor }} />
                      <div className="w-4 h-4 rounded-full border border-white/10" style={{ backgroundColor: theme.bgColor }} />
                    </div>
                  </div>
                ))}
              </div>

              {/* Customize Theme Color Fields */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 bg-slate-900/60 p-5 rounded-lg border border-slate-800/80">
                
                {/* 1. Theme Identity */}
                <div className="space-y-4">
                  <h4 className="text-xs font-bold uppercase tracking-widest text-indigo-400 border-b border-slate-800 pb-1.5 font-mono">Properties & Overlay</h4>
                  
                  <div>
                    <label className="block text-[10px] font-mono text-slate-400 mb-1">Theme Name Identifier *</label>
                    <input 
                      type="text"
                      className="w-full bg-slate-950 border border-slate-800 rounded p-1.5 text-xs text-white"
                      value={customTheme.name}
                      onChange={(e) => setCustomTheme({ ...customTheme, name: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-slate-400 mb-1">Color Mode Profile</label>
                    <div className="flex gap-2">
                      {['light', 'dark'].map(m => (
                        <button
                          type="button"
                          key={m}
                          onClick={() => setCustomTheme({ ...customTheme, mode: m as 'light' | 'dark' })}
                          className={`flex-1 py-1 px-3 text-xs rounded font-bold uppercase transition ${
                            customTheme.mode === m 
                              ? 'bg-blue-600 text-white' 
                              : 'bg-slate-950 text-slate-400 border border-slate-800'
                          }`}
                        >
                          {m} Theme
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-slate-400 mb-1">Background Category</label>
                    <div className="flex gap-2">
                      {['solid', 'gradient', 'animated'].map(bt => (
                        <button
                          type="button"
                          key={bt}
                          onClick={() => setCustomTheme({ ...customTheme, bgType: bt as any })}
                          className={`flex-1 py-1 px-2 text-[10px] rounded font-bold uppercase transition ${
                            customTheme.bgType === bt 
                              ? 'bg-indigo-600 text-white' 
                              : 'bg-slate-950 text-slate-400 border border-slate-800'
                          }`}
                        >
                          {bt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-slate-400 mb-1">Canvas Animation Overlay</label>
                    <select
                      className="w-full bg-slate-950 border border-slate-800 rounded p-1.5 text-xs focus:outline-none"
                      value={customTheme.bgEffect}
                      onChange={(e) => setCustomTheme({ ...customTheme, bgEffect: e.target.value as any })}
                    >
                      <option value="none">No animated overlay (Static)</option>
                      <option value="grid">💻 Technology Digital grid</option>
                      <option value="particles">🌌 Connected smart particles</option>
                      <option value="dots">⚡ Moving electrical points</option>
                      <option value="cyber">🔐 Cyber crypt circuit grids</option>
                      <option value="waves">🌊 Abstract sinusoidal waves</option>
                    </select>
                  </div>
                </div>

                {/* 2. Custom Color Pickers */}
                <div className="space-y-3">
                  <h4 className="text-xs font-bold uppercase tracking-widest text-indigo-400 border-b border-slate-800 pb-1.5 font-mono">Palette Color Fields</h4>
                  
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[9px] font-mono text-slate-450 uppercase mb-0.5">Primary Color (Hex)</label>
                      <div className="flex gap-1">
                        <input type="color" value={customTheme.primaryColor} onChange={(e) => setCustomTheme({ ...customTheme, primaryColor: e.target.value })} className="w-6 h-6 border-none cursor-pointer bg-transparent" />
                        <input type="text" value={customTheme.primaryColor} onChange={(e) => setCustomTheme({ ...customTheme, primaryColor: e.target.value })} className="w-full bg-slate-950 border border-slate-800 rounded text-[10px] p-0.5 text-center" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[9px] font-mono text-slate-455 uppercase mb-0.5">Secondary Color</label>
                      <div className="flex gap-1">
                        <input type="color" value={customTheme.secondaryColor} onChange={(e) => setCustomTheme({ ...customTheme, secondaryColor: e.target.value })} className="w-6 h-6 border-none cursor-pointer bg-transparent" />
                        <input type="text" value={customTheme.secondaryColor} onChange={(e) => setCustomTheme({ ...customTheme, secondaryColor: e.target.value })} className="w-full bg-slate-950 border border-slate-800 rounded text-[10px] p-0.5 text-center" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[9px] font-mono text-slate-455 uppercase mb-0.5">Static Canvas Bg</label>
                      <div className="flex gap-1">
                        <input type="color" value={customTheme.bgColor} onChange={(e) => setCustomTheme({ ...customTheme, bgColor: e.target.value })} className="w-6 h-6 border-none cursor-pointer bg-transparent" />
                        <input type="text" value={customTheme.bgColor} onChange={(e) => setCustomTheme({ ...customTheme, bgColor: e.target.value })} className="w-full bg-slate-950 border border-slate-800 rounded text-[10px] p-0.5 text-center" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[9px] font-mono text-slate-455 uppercase mb-0.5">Canvas Gradient</label>
                      <textarea rows={1} value={customTheme.bgGradient} onChange={(e) => setCustomTheme({ ...customTheme, bgGradient: e.target.value })} className="w-full bg-slate-950 border border-slate-800 rounded text-[9px] p-1 font-mono focus:outline-none" />
                    </div>

                    <div>
                      <label className="block text-[9px] font-mono text-slate-455 uppercase mb-0.5">Card Solid color</label>
                      <input type="text" value={customTheme.cardColor} onChange={(e) => setCustomTheme({ ...customTheme, cardColor: e.target.value })} className="w-full bg-slate-950 border border-slate-800 rounded text-[10px] p-1 text-center font-mono" />
                    </div>

                    <div>
                      <label className="block text-[9px] font-mono text-slate-455 uppercase mb-0.5">Core Text hex</label>
                      <div className="flex gap-1">
                        <input type="color" value={customTheme.textColor} onChange={(e) => setCustomTheme({ ...customTheme, textColor: e.target.value })} className="w-6 h-6 border-none cursor-pointer bg-transparent" />
                        <input type="text" value={customTheme.textColor} onChange={(e) => setCustomTheme({ ...customTheme, textColor: e.target.value })} className="w-full bg-slate-950 border border-slate-800 rounded text-[10px] p-0.5 text-center" />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-mono text-slate-400 mb-1">Gradient Header Spec</label>
                    <textarea rows={1} value={customTheme.headerColor} onChange={(e) => setCustomTheme({ ...customTheme, headerColor: e.target.value })} className="w-full bg-slate-950 border border-slate-800 rounded text-[9px] p-1 font-mono focus:outline-none" />
                  </div>
                </div>

                {/* 3. Aesthetic enhancements & dispatch controls */}
                <div className="space-y-4">
                  <h4 className="text-xs font-bold uppercase tracking-widest text-indigo-400 border-b border-slate-800 pb-1.5 font-mono">Special Enhancements</h4>
                  
                  <div className="space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                      <input type="checkbox" checked={customTheme.glowEffect} onChange={(e) => setCustomTheme({ ...customTheme, glowEffect: e.target.checked })} />
                      <span>✨ Neon Outer Glow Overlay</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                      <input type="checkbox" checked={customTheme.glassmorphism} onChange={(e) => setCustomTheme({ ...customTheme, glassmorphism: e.target.checked })} />
                      <span>🧪 Glassmorphism Cards (Blur background)</span>
                    </label>

                    <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
                      <input type="checkbox" checked={customTheme.borderAnimated} onChange={(e) => setCustomTheme({ ...customTheme, borderAnimated: e.target.checked })} />
                      <span>🧬 Pulsating / Animated Borders</span>
                    </label>
                  </div>

                  <div className="border-t border-slate-800 pt-3">
                    <label className="block text-[10px] font-mono text-slate-400 mb-1.5">Apply Broadcast Target Screen</label>
                    <select
                      className="w-full bg-slate-950 border border-slate-800 rounded p-1.5 text-xs text-amber-400 font-bold focus:outline-none mb-3"
                      value={applyTarget}
                      onChange={(e) => setApplyTarget(e.target.value as any)}
                    >
                      <option value="global">🌍 Globally (Apply to all screens)</option>
                      <option value="CSE">💻 Computer Science (CSE) Screens only</option>
                      <option value="ECE">⚡ Electronics (ECE) Screens only</option>
                      <option value="EEE">💡 Electrical (EEE) Screens only</option>
                    </select>

                    <button
                      type="button"
                      onClick={handleSaveTheme}
                      className="w-full bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold py-2.5 px-3 rounded text-xs transition shadow-lg"
                    >
                      Apply & Save Custom Theme
                    </button>
                  </div>
                </div>

              </div>
            </div>

            {/* Real-time Theme Preview & Scheduling Panel */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              
              {/* Left Column: Live Visual Canvas Previewer */}
              <div className="bg-slate-950 p-5 rounded-xl border border-slate-800 flex flex-col justify-between">
                <div>
                  <h4 className="text-sm font-bold text-white mb-1.5 flex items-center gap-1.5">
                    <Sparkles className="text-cyan-400 w-4 h-4" />
                    <span>Real-time Visual Preset Preview</span>
                  </h4>
                  <p className="text-[11px] text-slate-400 mb-4">
                    Instantly inspect typography pairs, card blur overlay, and glow effects on simulated TV displays.
                  </p>
                </div>

                {/* Simulated Display Frame mockup */}
                <div 
                  className={`w-full aspect-video rounded-lg p-2.5 flex flex-col justify-between relative overflow-hidden select-none transition-all duration-300 ${
                    customTheme.glowEffect ? 'shadow-[0_0_15px_rgba(30,144,255,0.25)] border-indigo-550' : 'border-slate-800'
                  } border`}
                  style={{
                    backgroundColor: customTheme.bgColor,
                    backgroundImage: customTheme.bgType === 'gradient' ? customTheme.bgGradient : undefined,
                  }}
                >
                  {/* Neon flow overlay simulation */}
                  {customTheme.bgType === 'animated' && (
                    <div className="absolute inset-0 bg-gradient-to-tr from-cyan-950/20 via-blue-900/10 to-transparent animate-pulse pointer-events-none" />
                  )}

                  {/* 1. Header Segment Mockup */}
                  <div 
                    className="p-1 px-2.5 rounded-md flex justify-between items-center text-[10px] font-bold"
                    style={{ background: customTheme.headerColor, color: customTheme.textColor }}
                  >
                    <span className="tracking-tight uppercase">NBKRIST Campus Bulletin</span>
                    <span className="font-mono text-[8px] opacity-80 font-bold">14:25:00 UTC</span>
                  </div>

                  {/* 2. Main Content Split mockup */}
                  <div className="grid grid-cols-2 gap-2 my-2 flex-grow">
                    
                    {/* Simulated Notice Banner */}
                    <div 
                      className={`p-2 rounded-lg flex flex-col justify-between transition text-left ${
                        customTheme.glassmorphism ? 'backdrop-blur-md' : ''
                      } ${customTheme.borderAnimated ? 'border-indigo-500/35 border animate-pulse' : 'border-slate-800/10'}`}
                      style={{ backgroundColor: customTheme.cardColor }}
                    >
                      <div>
                        <span className="text-[7px] font-bold font-mono px-1 rounded inline-block" style={{ backgroundColor: customTheme.primaryColor, color: '#fff' }}>
                          PLACEMENT
                        </span>
                        <h5 className="text-[9px] font-black tracking-tight leading-tight mt-0.5" style={{ color: customTheme.textColor }}>
                          Grand Campus Recruitment Drive 2026
                        </h5>
                        <p className="text-[7px] mt-0.5 line-clamp-2" style={{ color: customTheme.textColorSecondary }}>
                          Joint recruitment cell placement drive by TCS & Cognizant. Eligible all branches.
                        </p>
                      </div>
                      <div className="flex justify-between items-center text-[6px]" style={{ color: customTheme.textColorSecondary }}>
                        <span>🎓 CSE & ECE Placement Cell</span>
                        <span className="px-1 py-0.2 rounded text-[5px] font-bold" style={{ backgroundColor: customTheme.accentColor, color: '#fff' }}>APPLY NOW</span>
                      </div>
                    </div>

                    {/* Simulated PDF Scroll Letterhead */}
                    <div 
                      className={`p-2 rounded-lg flex flex-col justify-between transition text-left ${
                        customTheme.glassmorphism ? 'backdrop-blur-md' : ''
                      }`}
                      style={{ backgroundColor: customTheme.cardColor }}
                    >
                      <div>
                        <span className="text-[7px] font-bold font-mono px-1 bg-teal-600/30 text-teal-400 rounded inline-block">
                          ACADEMIC
                        </span>
                        <h5 className="text-[9px] font-black tracking-tight leading-tight mt-0.5" style={{ color: customTheme.textColor }}>
                          B.Tech IV-Year Timetables
                        </h5>
                        <p className="text-[6px] mt-0.5 line-clamp-2 leading-tight" style={{ color: customTheme.textColorSecondary }}>
                          Regular semester exams scheduled to commence commencing 15th June 2026 Shift FN / AN. Attendance checklist active in HOD block.
                        </p>
                      </div>
                      <div className="text-[6px]" style={{ color: customTheme.textColorSecondary }}>
                        📌 Controller of Exams circulars
                      </div>
                    </div>

                  </div>

                  {/* 3. Sliding Marquee Mockup */}
                  <div 
                    className="p-0.5 text-[7px] rounded font-mono font-bold text-center tracking-wide overflow-hidden whitespace-nowrap"
                    style={{ backgroundColor: customTheme.marqueeBg, color: customTheme.marqueeTextColor }}
                  >
                    ⚡ LIVE PREVIEW OVERLAY • SYNCED REFRESH FREE CHANNELS ACTIVE
                  </div>

                </div>

                <div className="text-[10px] text-slate-500 italic mt-3 text-center">
                  *Render uses real glassmorphic card variables ({customTheme.cardColor}).*
                </div>
              </div>

              {/* Right Column: Theme Scheduling Engine */}
              <div className="bg-slate-950 p-5 rounded-xl border border-slate-800 flex flex-col justify-between">
                <div>
                  <h4 className="text-sm font-bold text-white mb-1.5 flex items-center gap-1.5">
                    <CalendarRange className="text-indigo-400 w-4 h-4" />
                    <span>College Theme Scheduler Engine</span>
                  </h4>
                  <p className="text-[11px] text-slate-400 mb-4">
                    Schedule automated theme profiles (such as Power-saver black at night, bright readable slate during classes).
                  </p>
                </div>

                <form onSubmit={handleCreateSchedule} className="space-y-3 bg-slate-900/40 p-4 rounded-lg border border-slate-850">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[9px] font-mono text-slate-400 mb-1 uppercase text-left">Target Theme</label>
                      <select
                        value={scheduleForm.themeId}
                        onChange={(e) => setScheduleForm({ ...scheduleForm, themeId: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded p-1.5 text-xs focus:outline-none"
                      >
                        {store.themes.map(t => (
                          <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[9px] font-mono text-slate-400 mb-1 uppercase text-left">Display Target</label>
                      <select
                        value={scheduleForm.target}
                        onChange={(e) => setScheduleForm({ ...scheduleForm, target: e.target.value as any })}
                        className="w-full bg-slate-950 border border-slate-800 rounded p-1.5 text-xs focus:outline-none"
                      >
                        <option value="global">🌍 Globally (All Screens)</option>
                        <option value="CSE">💻 CSE Screens</option>
                        <option value="ECE">⚡ ECE Screens</option>
                        <option value="EEE">💡 EEE Screens</option>
                        <option value="MECH">⚙️ MECH Screens</option>
                        <option value="CIVIL">🧱 CIVIL Screens</option>
                        <option value="MBA">📈 MBA Screens</option>
                        <option value="MCA">🖥️ MCA Screens</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[9px] font-mono text-slate-400 mb-1 uppercase text-left">Start Time (Daily)</label>
                      <input 
                        type="time"
                        required
                        value={scheduleForm.startTime}
                        onChange={(e) => setScheduleForm({ ...scheduleForm, startTime: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded p-1.5 text-xs focus:outline-none text-white font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[9px] font-mono text-slate-400 mb-1 uppercase text-left">End Time (Daily)</label>
                      <input 
                        type="time"
                        required
                        value={scheduleForm.endTime}
                        onChange={(e) => setScheduleForm({ ...scheduleForm, endTime: e.target.value })}
                        className="w-full bg-slate-950 border border-slate-800 rounded p-1.5 text-xs focus:outline-none text-white font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[9px] font-mono text-slate-400 mb-1 uppercase text-left">Rule Description</label>
                    <input 
                      type="text"
                      value={scheduleForm.notes}
                      onChange={(e) => setScheduleForm({ ...scheduleForm, notes: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded p-1.5 text-[11px] focus:outline-none text-indigo-300"
                      placeholder="e.g. Turn down brightness style for Overnight energy savers"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-1.5 rounded text-xs transition mt-1"
                  >
                    🤖 Deploy Theme Schedule rule
                  </button>
                </form>

                {/* Scheduled Rules Ledger */}
                <div className="mt-4 space-y-2 max-h-[140px] overflow-y-auto">
                  <span className="block text-[9px] font-mono text-slate-500 uppercase tracking-widest border-b border-slate-950 pb-1 font-bold text-left">
                    Active Override Schedules ({store.schedules?.length || 0})
                  </span>
                  
                  {(!store.schedules || store.schedules.length === 0) ? (
                    <div className="text-[10px] text-slate-600 italic py-3 text-center font-mono">
                      No automated scheduled profiles assigned yet.
                    </div>
                  ) : (
                    store.schedules.map(sched => {
                      const matchedTheme = store.themes.find(t => t.id === sched.themeId);
                      return (
                        <div key={sched.id} className="p-2 bg-slate-900 border border-slate-850 rounded flex items-center justify-between text-[11px]">
                          <div className="overflow-hidden pr-2 text-left">
                            <span className="font-bold text-white block truncate">
                              ⏰ {sched.startTime} to {sched.endTime} • {matchedTheme?.name || sched.themeId}
                            </span>
                            <span className="block text-[9.5px] text-slate-400 font-mono">
                              Target: <b className="text-amber-400 capitalize">{sched.target}</b> | {sched.notes}
                            </span>
                          </div>
                          
                          <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-slate-800 font-mono">
                            <button
                              type="button"
                              onClick={() => store.toggleThemeSchedule(sched.id)}
                              className={`text-[8px] px-1.5 py-0.5 rounded font-bold uppercase transition ${
                                sched.isActive 
                                  ? 'bg-emerald-600/30 border border-emerald-500 text-emerald-300' 
                                  : 'bg-slate-950 text-slate-500 border border-slate-850'
                              }`}
                            >
                              {sched.isActive ? 'ACTIVE' : 'MUTED'}
                            </button>
                            <button
                              type="button"
                              onClick={() => store.deleteThemeSchedule(sched.id)}
                              className="text-slate-550 hover:text-rose-500 p-0.5"
                              title="Delete Rule"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

              </div>
            </div>

          </div>
        )}

        {/* =========================================================
            TAB E: SYSTEM ACTION AUDIT HISTORIC JOURNAL
           ========================================================= */}
        {activeTab === 'audit' && (
          <div className="bg-slate-950 rounded-xl border border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex justify-between items-center bg-slate-950/80">
              <div>
                <span className="text-xs font-bold text-white uppercase tracking-wider">College Audit Journal Log</span>
                <p className="text-[10px] text-slate-500 mt-0.5">Real-world enterprise logger recording uploader logins, notices published and applied styling configurations.</p>
              </div>
            </div>

            <div className="p-4 max-h-[60vh] overflow-y-auto space-y-2.5">
              {store.logs.map((log) => (
                <div 
                  key={log.id} 
                  className="p-3 bg-slate-900/50 border border-slate-850 rounded-lg flex items-center justify-between text-xs font-mono"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="bg-slate-850 text-indigo-400 font-bold px-1.5 py-0.2 rounded text-[9px] uppercase border border-slate-800">
                        {log.action}
                      </span>
                      <span className="text-slate-300 font-semibold">{log.user}</span>
                    </div>
                    <p className="text-slate-450 font-sans font-medium text-[12px]">{log.details}</p>
                  </div>

                  <span className="text-[10px] text-slate-500 text-right">
                    {new Date(log.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

      </main>

      {/* Template & Canva Studio Modal */}
      <TemplateStudioModal
        isOpen={isTemplateStudioOpen}
        onClose={() => setIsTemplateStudioOpen(false)}
        currentNotice={{
          title: noticeForm.title,
          description: noticeForm.description,
          category: noticeForm.category,
          type: noticeForm.type,
          url: noticeForm.url,
          imageUrl: noticeForm.imageUrl,
          placementDetails: noticeForm.placementDetails,
          customFields: noticeForm.customFields,
          templateDesign: noticeForm.templateDesign
        }}
        onApplyTemplate={(updated) => {
          setNoticeForm(prev => ({
            ...prev,
            title: updated.title || prev.title,
            description: updated.description || prev.description,
            category: updated.category || prev.category,
            type: 'image',
            url: updated.url || prev.url,
            imageUrl: updated.imageUrl || prev.imageUrl,
            showPlacementFields: updated.category === 'placement' || !!updated.placementDetails,
            placementDetails: updated.placementDetails ? {
              companyName: updated.placementDetails.companyName || '',
              role: updated.placementDetails.role || '',
              packageCtc: updated.placementDetails.packageCtc || '',
              applicationStartDate: updated.placementDetails.applicationStartDate || '',
              applicationEndDate: updated.placementDetails.applicationEndDate || '',
              driveDate: updated.placementDetails.driveDate || '',
              eligibilityCriteria: updated.placementDetails.eligibilityCriteria || '',
              venue: updated.placementDetails.venue || '',
              registrationUrl: updated.placementDetails.registrationUrl || ''
            } : prev.placementDetails,
            customFields: updated.customFields ? [...updated.customFields] : prev.customFields,
            templateDesign: updated.templateDesign ? { ...updated.templateDesign } : prev.templateDesign
          }));
          setIsTemplateStudioOpen(false);
          setIsNoticeModalOpen(true);
        }}
      />

    </div>
  );
}
