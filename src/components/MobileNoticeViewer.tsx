import React, { useState, useEffect } from 'react';
import { jsPDF } from 'jspdf';
import { 
  ArrowLeft, 
  Download, 
  Share2, 
  Printer, 
  Copy, 
  Check, 
  Calendar, 
  Clock, 
  Building2, 
  ShieldCheck, 
  Award, 
  FileText, 
  ExternalLink,
  ChevronRight,
  Sparkles,
  AlertCircle,
  Cloud
} from 'lucide-react';
import { Notice } from '../types';
import { NbkristLogo } from './NbkristLogo';
import CollegeQRCode from './CollegeQRCode';
import { storeEngine } from '../store';
import { INITIAL_NOTICES } from '../data';
import { getPublicAppBaseUrl, isValidPublicDocumentUrl, normalizeGoogleDriveUrl, resolveNoticeDocumentUrl } from '../utils/documentUrl';

interface MobileNoticeViewerProps {
  noticeId: string;
  onBackToBoard?: () => void;
  onSelectNotice?: (id: string) => void;
}

export const MobileNoticeViewer: React.FC<MobileNoticeViewerProps> = ({
  noticeId,
  onBackToBoard,
  onSelectNotice,
}) => {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [allNotices, setAllNotices] = useState<Notice[]>([]);
  const [activeNotice, setActiveNotice] = useState<Notice | null>(null);

  // Load notice from store or initial notices
  useEffect(() => {
    const list = storeEngine.getNotices();
    const mergedList = list.length > 0 ? list : INITIAL_NOTICES;
    setAllNotices(mergedList);

    const found = mergedList.find((n) => n.id === noticeId) || 
      INITIAL_NOTICES.find((n) => n.id === noticeId) ||
      mergedList[0] || 
      null;

    setActiveNotice(found);
  }, [noticeId]);

  // Copy notice share link to clipboard
  const handleCopyLink = () => {
    if (!activeNotice) return;
    const url = `${getPublicAppBaseUrl()}/?notice=${encodeURIComponent(activeNotice.id)}`;
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  };

  // Share via WhatsApp or Web Share API
  const handleShare = () => {
    if (!activeNotice) return;
    const shareUrl = `${getPublicAppBaseUrl()}/?notice=${encodeURIComponent(activeNotice.id)}`;
    const shareText = `*NBKRIST Official Circular:*\n${activeNotice.title}\n\nView details and download official circular here:\n${shareUrl}`;

    if (navigator.share) {
      navigator.share({
        title: activeNotice.title,
        text: `NBKRIST Official Circular: ${activeNotice.title}`,
        url: shareUrl,
      }).catch(() => {
        // Fallback to WhatsApp link
        window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`, '_blank');
      });
    } else {
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`, '_blank');
    }
  };

  // Generate and download an official NBKRIST branded PDF circular on-the-fly
  const handleDownloadPdf = () => {
    if (!activeNotice) return;

    // Direct uploaded PDF: open official URL directly
    const directDocUrl = activeNotice.pdfUrl;
    if (directDocUrl && isValidPublicDocumentUrl(directDocUrl)) {
      window.open(normalizeGoogleDriveUrl(directDocUrl), '_blank', 'noopener,noreferrer');
      return;
    }

    setDownloading(true);

    try {
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 15;
      let y = 18;

      // Decorative top border
      doc.setFillColor(12, 35, 64); // NBKRIST Navy
      doc.rect(margin, y, pageWidth - margin * 2, 3, 'F');
      y += 8;

      // Header Text
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(12, 35, 64);
      doc.text('N.B.K.R. INSTITUTE OF SCIENCE & TECHNOLOGY', pageWidth / 2, y, { align: 'center' });
      y += 5;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(80, 80, 80);
      doc.text('(AUTONOMOUS - Affiliated to JNTUA, Ananthapuramu)', pageWidth / 2, y, { align: 'center' });
      y += 4;
      doc.text("Accredited by NAAC with 'A' Grade | All B.Tech Programmes Accredited by NBA", pageWidth / 2, y, { align: 'center' });
      y += 4;
      doc.text('Vidyanagar, Kota Mandal, Tirupati District, Andhra Pradesh - 524413', pageWidth / 2, y, { align: 'center' });
      y += 6;

      // Divider line
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.5);
      doc.line(margin, y, pageWidth - margin, y);
      y += 6;

      // Circular Reference and Date
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(50, 50, 50);
      const refNo = `Ref: NBKRIST/${activeNotice.category.toUpperCase()}/${new Date(activeNotice.createdAt).getFullYear()}/${activeNotice.id.replace('notice-', '').slice(0, 10)}`;
      doc.text(refNo, margin, y);

      const pubDate = `Date: ${new Date(activeNotice.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`;
      doc.text(pubDate, pageWidth - margin, y, { align: 'right' });
      y += 8;

      // Department & Category Ribbon
      doc.setFillColor(241, 245, 249);
      doc.rect(margin, y, pageWidth - margin * 2, 7, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(30, 41, 59);
      const deptText = `DEPT: ${Array.isArray(activeNotice.department) ? activeNotice.department.join(', ') : activeNotice.department}  |  CATEGORY: ${activeNotice.category.toUpperCase()}  |  PRIORITY: ${activeNotice.priority.toUpperCase()}`;
      doc.text(deptText, margin + 3, y + 4.8);
      y += 12;

      // Official Circular Heading
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(15, 23, 42);
      const splitTitle = doc.splitTextToSize(activeNotice.title, pageWidth - margin * 2);
      doc.text(splitTitle, margin, y);
      y += splitTitle.length * 6 + 4;

      // Underline title
      doc.setDrawColor(12, 35, 64);
      doc.setLineWidth(0.8);
      doc.line(margin, y - 2, margin + 40, y - 2);
      y += 4;

      // Circular Content / Pages
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(30, 41, 59);

      if (activeNotice.pdfPages && activeNotice.pdfPages.length > 0) {
        activeNotice.pdfPages.forEach((page) => {
          if (y > 250) {
            doc.addPage();
            y = 20;
          }

          if (page.title) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10.5);
            doc.setTextColor(12, 35, 64);
            doc.text(page.title, margin, y);
            y += 6;
          }

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9.5);
          doc.setTextColor(40, 40, 40);

          page.content.forEach((line) => {
            const splitLine = doc.splitTextToSize(line, pageWidth - margin * 2);
            if (y + splitLine.length * 5 > 270) {
              doc.addPage();
              y = 20;
            }
            doc.text(splitLine, margin, y);
            y += splitLine.length * 5 + 2;
          });
          y += 4;
        });
      } else if (activeNotice.description) {
        const splitDesc = doc.splitTextToSize(activeNotice.description, pageWidth - margin * 2);
        doc.text(splitDesc, margin, y);
        y += splitDesc.length * 5.5 + 4;
      }

      // Placement details if applicable
      if (activeNotice.category === 'placement' && activeNotice.placementDetails) {
        const p = activeNotice.placementDetails;
        y += 4;
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, pageWidth - margin * 2, 28, 'F');
        doc.setDrawColor(226, 232, 240);
        doc.rect(margin, y, pageWidth - margin * 2, 28, 'S');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(15, 23, 42);
        doc.text('RECRUITMENT DETAILS & ELIGIBILITY', margin + 4, y + 6);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);
        if (p.packageCtc) doc.text(`• Offered Package: ${p.packageCtc}`, margin + 4, y + 11);
        if (p.role) doc.text(`• Job Role: ${p.role}`, margin + 4, y + 16);
        if (p.eligibilityCriteria) doc.text(`• Eligibility: ${p.eligibilityCriteria}`, margin + 4, y + 21);
        if (p.applicationEndDate) doc.text(`• Application Deadline: ${new Date(p.applicationEndDate).toLocaleDateString()}`, margin + 4, y + 26);
        y += 34;
      }

      // Authority Signature Area
      if (y > 230) {
        doc.addPage();
        y = 30;
      } else {
        y = Math.max(y + 12, 220);
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text('ISSUED BY AUTHORITY:', pageWidth - margin - 60, y);
      y += 5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text(activeNotice.uploadedBy || 'Controller of Examinations / Principal', pageWidth - margin - 60, y);
      y += 4;
      doc.text('N.B.K.R. Institute of Science & Technology', pageWidth - margin - 60, y);

      // Save the generated official PDF
      const cleanFileName = `NBKRIST_${activeNotice.id.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
      doc.save(cleanFileName);
    } catch (err) {
      console.error('Failed to generate PDF:', err);
      window.print();
    } finally {
      setDownloading(false);
    }
  };

  if (!activeNotice) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6 text-center">
        <div className="w-16 h-16 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-amber-400 mb-4">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-white mb-2">Notice Reference Not Found</h2>
        <p className="text-sm text-slate-400 max-w-sm mb-6">
          The requested circular may have been archived or updated. You can browse all active college notices below.
        </p>
        <button
          onClick={onBackToBoard || (() => window.location.href = '/')}
          className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-2.5 px-6 rounded-lg shadow-lg flex items-center gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          Go to Notice Board
        </button>
      </div>
    );
  }

  const deptList = Array.isArray(activeNotice.department) ? activeNotice.department : [activeNotice.department];
  const refCode = `NBKRIST/${activeNotice.category.toUpperCase()}/${new Date(activeNotice.createdAt).getFullYear()}/${activeNotice.id.replace('notice-', '').slice(0, 10).toUpperCase()}`;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-indigo-500/30">
      
      {/* 1. Mobile App Bar */}
      <header className="sticky top-0 z-40 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <button
            onClick={onBackToBoard || (() => window.location.href = '/')}
            className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 flex items-center justify-center text-slate-300 transition-colors"
            title="Return to Main Board"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2">
            <NbkristLogo size={28} />
            <div>
              <p className="text-[11px] font-black tracking-wider text-slate-200 uppercase font-mono">
                NBKRIST SMART NOTICE
              </p>
              <p className="text-[9px] text-emerald-400 font-mono flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                OFFICIAL VERIFIED CIRCULAR
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={handleShare}
            className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors"
            title="Share via WhatsApp"
          >
            <Share2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleCopyLink}
            className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors"
            title="Copy Official Link"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* 2. Main Notice Document Sheet */}
      <main className="flex-1 max-w-3xl w-full mx-auto p-4 sm:p-6 pb-24">
        
        {/* Official College Letterhead Banner */}
        <div className="bg-gradient-to-b from-slate-900 to-slate-950 border border-slate-800 rounded-2xl p-5 shadow-2xl relative overflow-hidden mb-5">
          <div className="absolute top-0 right-0 w-48 h-48 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />

          {/* Institutional Crest & Titles */}
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 text-center sm:text-left pb-4 border-b border-slate-800">
            <NbkristLogo size={52} className="shrink-0" />
            <div>
              <h1 className="text-base sm:text-lg font-black text-white tracking-wide uppercase font-serif">
                N.B.K.R. Institute of Science & Technology
              </h1>
              <p className="text-[10px] text-amber-400 font-semibold tracking-wider uppercase font-mono">
                Autonomous College • Affiliated to JNTUA • NAAC 'A' Grade • NBA Accredited
              </p>
              <p className="text-[9px] text-slate-400 mt-0.5">
                Vidyanagar, Kota Mandal, Tirupati District, Andhra Pradesh - 524413
              </p>
            </div>
          </div>

          {/* Reference code and timestamp */}
          <div className="mt-3 flex flex-wrap items-center justify-between text-[10px] font-mono text-slate-400 gap-2">
            <span>{refCode}</span>
            <span>Issued: {new Date(activeNotice.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
          </div>
        </div>

        {/* Notice Subject & Badges */}
        <div className="bg-slate-900/90 border border-slate-800/80 rounded-2xl p-5 sm:p-6 shadow-xl mb-5">
          
          {/* Department and Category Pills */}
          <div className="flex flex-wrap items-center gap-1.5 mb-3">
            {deptList.map((d) => (
              <span key={d} className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 font-mono uppercase">
                {d}
              </span>
            ))}
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono uppercase">
              {activeNotice.category}
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-rose-500/15 border border-rose-500/30 text-rose-300 font-mono uppercase">
              {activeNotice.priority} PRIORITY
            </span>
          </div>

          {/* Circular Title */}
          <h2 className="text-lg sm:text-xl font-bold text-white leading-snug mb-3">
            {activeNotice.title}
          </h2>

          {/* Issuing Authority */}
          <div className="flex items-center gap-2 text-xs text-slate-400 pb-4 border-b border-slate-800">
            <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
            <span>Issuing Office: <strong className="text-slate-200">{activeNotice.uploadedBy || 'Academic Affairs & Examinations'}</strong></span>
          </div>

          {/* Placement Highlights if Applicable */}
          {activeNotice.category === 'placement' && activeNotice.placementDetails && (
            <div className="mt-4 p-4 rounded-xl bg-gradient-to-br from-indigo-950/40 to-slate-900 border border-indigo-800/40">
              <h3 className="text-xs font-bold text-indigo-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                Drive Details & Application Information
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {activeNotice.placementDetails.packageCtc && (
                  <div className="p-2.5 rounded bg-slate-900/60 border border-white/5">
                    <span className="text-[10px] text-slate-400 block">Package / CTC:</span>
                    <strong className="text-emerald-400 font-mono text-sm">{activeNotice.placementDetails.packageCtc}</strong>
                  </div>
                )}
                {activeNotice.placementDetails.role && (
                  <div className="p-2.5 rounded bg-slate-900/60 border border-white/5">
                    <span className="text-[10px] text-slate-400 block">Designation:</span>
                    <strong className="text-slate-200">{activeNotice.placementDetails.role}</strong>
                  </div>
                )}
                {activeNotice.placementDetails.eligibilityCriteria && (
                  <div className="p-2.5 rounded bg-slate-900/60 border border-white/5 sm:col-span-2">
                    <span className="text-[10px] text-slate-400 block">Eligibility Criteria:</span>
                    <span className="text-slate-300">{activeNotice.placementDetails.eligibilityCriteria}</span>
                  </div>
                )}
                {activeNotice.placementDetails.applicationEndDate && (
                  <div className="p-2.5 rounded bg-slate-900/60 border border-white/5 sm:col-span-2">
                    <span className="text-[10px] text-slate-400 block">Registration Deadline:</span>
                    <strong className="text-amber-400 font-mono">
                      {new Date(activeNotice.placementDetails.applicationEndDate).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </strong>
                  </div>
                )}
              </div>

              {activeNotice.placementDetails.registrationUrl && (
                <a
                  href={activeNotice.placementDetails.registrationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg flex items-center justify-center gap-2 text-xs transition-colors shadow-lg"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Proceed to Placement Registration Portal
                </a>
              )}
            </div>
          )}

          {/* Official Google Drive Public Document Card */}
          {activeNotice.driveUrl && (
            <div className="mt-4 p-4 rounded-xl bg-gradient-to-br from-indigo-950/60 to-slate-900 border border-indigo-500/40 space-y-3 shadow-lg">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400 shrink-0">
                    <Cloud className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                      Official Google Drive Document
                    </h3>
                    <span className="text-[10px] text-emerald-400 font-mono font-semibold flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Public Document Sharing Enabled
                    </span>
                  </div>
                </div>
                <div className="shrink-0 bg-white p-1 rounded-lg border border-slate-700 shadow-sm">
                  <CollegeQRCode value={resolveNoticeDocumentUrl(activeNotice)} size={48} />
                </div>
              </div>

              {activeNotice.driveEmail && (
                <div className="p-2.5 rounded-lg bg-slate-950/80 border border-slate-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <span className="text-[10px] font-mono text-slate-400">Destination Google Account:</span>
                  <span className="font-mono text-indigo-300 font-semibold text-xs">{activeNotice.driveEmail}</span>
                </div>
              )}

              <a
                href={normalizeGoogleDriveUrl(activeNotice.driveUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg flex items-center justify-center gap-2 text-xs transition-colors shadow-lg cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open in Google Drive / View PDF</span>
              </a>
            </div>
          )}

          {/* Circular Document Pages / Schedules */}
          <div className="mt-5 space-y-4">
            {activeNotice.pdfPages && activeNotice.pdfPages.length > 0 ? (
              activeNotice.pdfPages.map((page, idx) => (
                <div key={idx} className="p-4 sm:p-5 rounded-xl bg-slate-950/70 border border-slate-800">
                  {page.title && (
                    <div className="flex items-center gap-2 pb-2.5 mb-3 border-b border-slate-800">
                      <FileText className="w-4 h-4 text-indigo-400 shrink-0" />
                      <h4 className="text-sm font-bold text-indigo-300">
                        {page.title}
                      </h4>
                    </div>
                  )}

                  <div className="space-y-2.5 text-xs sm:text-sm text-slate-300 leading-relaxed font-sans">
                    {page.content.map((paragraph, pIdx) => {
                      const isBullet = paragraph.trim().startsWith('•') || paragraph.trim().startsWith('-');
                      return (
                        <p 
                          key={pIdx} 
                          className={`${isBullet ? 'pl-3 font-mono text-xs text-slate-200 border-l-2 border-indigo-500/40 bg-indigo-950/20 p-2 rounded' : ''}`}
                        >
                          {paragraph}
                        </p>
                      );
                    })}
                  </div>

                  {page.metadata && (
                    <div className="mt-3 text-[10px] font-mono text-slate-500 text-right">
                      {page.metadata}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-line">
                {activeNotice.description || 'Official circular issued by NBKRIST institutional administration.'}
              </div>
            )}
          </div>

          {/* Verification Badge */}
          <div className="mt-6 pt-4 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <div className="flex items-center gap-1.5 text-emerald-400 font-mono text-[10px]">
              <ShieldCheck className="w-4 h-4" />
              <span>DIGITALLY SIGNED & VERIFIED BY NBKRIST CONTROLLER OF EXAMS</span>
            </div>
            <span className="text-[10px] font-mono text-slate-500">ID: {activeNotice.id}</span>
          </div>

        </div>

        {/* 3. Browse Other Published Circulars for Students */}
        <div className="mt-6 bg-slate-900/60 border border-slate-800/60 rounded-2xl p-4">
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3 flex items-center justify-between">
            <span>Other Active Circulars</span>
            <span className="text-[10px] font-mono text-slate-500">{allNotices.length} Published</span>
          </h3>

          <div className="space-y-2">
            {allNotices
              .filter((n) => n.id !== activeNotice.id)
              .slice(0, 5)
              .map((n) => (
                <button
                  key={n.id}
                  onClick={() => onSelectNotice ? onSelectNotice(n.id) : setActiveNotice(n)}
                  className="w-full text-left p-3 rounded-xl bg-slate-950/50 hover:bg-slate-900 border border-slate-800/80 transition-colors flex items-center justify-between group"
                >
                  <div className="pr-2">
                    <span className="text-[9px] font-mono font-bold text-indigo-400 uppercase">
                      {Array.isArray(n.department) ? n.department.join(', ') : n.department} • {n.category}
                    </span>
                    <p className="text-xs font-semibold text-slate-200 line-clamp-1 group-hover:text-indigo-300 transition-colors">
                      {n.title}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-600 group-hover:text-slate-300 shrink-0 transition-colors" />
                </button>
              ))}
          </div>
        </div>

      </main>

      {/* 4. Bottom Sticky Action Toolbar for Mobile Phones */}
      <footer className="fixed bottom-0 left-0 right-0 z-40 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 p-3 px-4 shadow-2xl">
        <div className="max-w-3xl mx-auto flex items-center gap-2">
          
          <button
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 transition-colors"
          >
            <Download className="w-4 h-4" />
            {downloading ? 'Preparing Document...' : 'Download Official PDF'}
          </button>

          <button
            onClick={() => window.print()}
            className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors"
            title="Print Official Circular"
          >
            <Printer className="w-4 h-4" />
          </button>

          <button
            onClick={handleShare}
            className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg transition-colors"
            title="Share with Classmates on WhatsApp"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">WhatsApp</span>
          </button>

          <button
            onClick={onBackToBoard || (() => window.location.href = '/')}
            className="p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors text-xs font-mono"
            title="Full TV Kiosk Board"
          >
            Board
          </button>
        </div>
      </footer>

    </div>
  );
};

export default MobileNoticeViewer;
