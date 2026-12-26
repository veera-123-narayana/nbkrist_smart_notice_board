/**
 * Utilities for validating and resolving document download URLs
 * for QR code generation and mobile device access.
 */

// Disallowed internal placeholder strings or static template identifiers
const FORBIDDEN_STATIC_IDENTIFIERS = new Set([
  'custom_pdf',
  'custom_info',
  'custom_upload',
  'null',
  'undefined',
  '[object object]',
]);

// Patterns of fake, sample, or dummy URLs that lead to 404 Not Found or website home
const FAKE_OR_SAMPLE_PATTERNS = [
  /example\.com/i,
  /example\.org/i,
  /\$\{Date\.now\(\)\}/i,
  /date\.now\(\)/i,
];

/**
 * Checks whether a URL path points to a genuine backend-served document file
 * (e.g. /api/docs/public/<filename> or /uploads/<filename>).
 */
export function isBackendDocumentUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = trimmed.startsWith('/')
      ? new URL(trimmed, 'https://placeholder.local')
      : new URL(trimmed);
    const p = parsed.pathname;
    if (p.startsWith('/api/docs/public/')) {
      return p.slice('/api/docs/public/'.length).trim().length > 0;
    }
    if (p.startsWith('/uploads/')) {
      return p.slice('/uploads/'.length).trim().length > 0;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Returns the web base URL for external browser share buttons.
 */
export function getPublicAppBaseUrl(): string {
  if (typeof window !== 'undefined') {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'https://nbkristnoticeboard.netlify.app';
}

/**
 * Validates whether a given URL string is a genuine scannable public document, Drive link, or web URL.
 * Rejects blob:, data:, file:, localhost/loopback, bare app homepages, and internal view routes.
 */
export function isValidPublicDocumentUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  let trimmed = url.trim();
  if (!trimmed) return false;

  const lower = trimmed.toLowerCase();

  // Internal placeholders
  if (FORBIDDEN_STATIC_IDENTIFIERS.has(lower)) {
    return false;
  }

  // Always reject local browser/device-only URLs that cannot be scanned on a phone
  if (
    lower.startsWith('blob:') ||
    lower.startsWith('data:') ||
    lower.startsWith('file:') ||
    lower.startsWith('javascript:')
  ) {
    return false;
  }

  // Reject internal viewer/kiosk routes and placeholder strings
  if (
    lower.includes('window.location') ||
    lower.includes('view=kiosk') ||
    lower.includes('notice=view')
  ) {
    return false;
  }

  // Auto-prepend https:// if user omitted protocol for a web domain
  if (trimmed.startsWith('/')) {
    return false;
  }
  if (!lower.startsWith('https://') && !lower.startsWith('http://')) {
    trimmed = 'https://' + trimmed;
  }

  // Reject localhost and loopback/private networks for mobile phone scanning
  if (/^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(trimmed)) {
    return false;
  }
  if (/^https?:\/\/(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2[0-9]|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?(\/|$)/i.test(trimmed)) {
    return false;
  }

  // Reject fake sample patterns
  for (const pattern of FAKE_OR_SAMPLE_PATTERNS) {
    if (pattern.test(trimmed)) {
      return false;
    }
  }

  // Validate URL syntax
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      return false;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return false;
    }
  } catch {
    return false;
  }

  const host = parsed.hostname.toLowerCase();

  // Google Drive, Google Docs & Forms links are always valid
  if (
    host === 'drive.google.com' ||
    host === 'docs.google.com' ||
    host === 'forms.gle' ||
    host.endsWith('.google.com')
  ) {
    return true;
  }

  // Allow genuine backend document routes even on preview/host domains
  if (isBackendDocumentUrl(trimmed)) {
    return true;
  }

  // Reject bare notice board homepages / SPA hosts (unless pointing to a backend document path above)
  if (
    host.includes('nbkristnoticeboard.netlify.app') ||
    host.includes('ais-dev-') ||
    host.includes('ais-pre-')
  ) {
    return false;
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    try {
      const currentOrigin = window.location.origin.toLowerCase();
      if (parsed.origin.toLowerCase() === currentOrigin) {
        return false;
      }
    } catch {
      // Ignore origin comparison errors
    }
  }

  return true;
}

/**
 * Normalizes Google Drive and Docs sharing/viewing URLs into direct public view URLs.
 * Extracts the file ID and converts to standard universally accessible URL.
 * Tolerates links without https:// protocol.
 */
export function normalizeGoogleDriveUrl(url?: string | null): string {
  if (!url || typeof url !== 'string') return '';
  let trimmed = url.trim();
  if (!trimmed) return '';

  if (!/^https?:\/\//i.test(trimmed) && (trimmed.includes('drive.google.com') || trimmed.includes('docs.google.com') || trimmed.includes('forms.gle'))) {
    trimmed = 'https://' + trimmed;
  }

  // Extract file ID from drive.google.com/file/d/<ID>
  const fileDMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileDMatch && fileDMatch[1]) {
    return `https://drive.google.com/file/d/${fileDMatch[1]}/view`;
  }

  // Extract from id parameter: drive.google.com/open?id=<ID> or ?id=<ID>
  const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/i);
  if (trimmed.includes('drive.google.com') && idParamMatch && idParamMatch[1]) {
    return `https://drive.google.com/file/d/${idParamMatch[1]}/view`;
  }

  // Extract from drive.google.com/drive/folders/<ID>
  const folderMatch = trimmed.match(/drive\.google\.com\/drive\/folders\/([a-zA-Z0-9_-]+)/i);
  if (folderMatch && folderMatch[1]) {
    return `https://drive.google.com/drive/folders/${folderMatch[1]}`;
  }

  // Extract from docs.google.com/document/d/<ID>
  const docsMatch = trimmed.match(/docs\.google\.com\/(?:document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]+)/i);
  if (docsMatch && docsMatch[1]) {
    return `https://drive.google.com/file/d/${docsMatch[1]}/view`;
  }

  // Google forms
  const formMatch = trimmed.match(/docs\.google\.com\/forms\/d\/e?\/([a-zA-Z0-9_-]+)/i);
  if (formMatch && formMatch[1]) {
    return `https://docs.google.com/forms/d/e/${formMatch[1]}/viewform`;
  }

  return trimmed;
}

export function isGoogleDriveUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const lower = url.trim().toLowerCase();
  return lower.includes('drive.google.com') || lower.includes('docs.google.com') || lower.includes('forms.gle');
}

/**
 * Resolves the genuine scannable public document URL for a notice.
 * Prioritizes:
 * 1. Google Drive direct public document URL (notice.driveUrl or notice.pdfUrl)
 * 2. Direct Cloud Storage PDF public URL (notice.pdfUrl / notice.qrCodeData)
 * 3. Placement external registration links (e.g. Google Forms / career portal)
 * NEVER returns the Notice Board homepage, Netlify root, or generic notice ID URLs.
 * If no PDF is attached, returns empty string so that no invalid QR is generated.
 */
export function resolveNoticeDocumentUrl(notice?: {
  id?: string;
  pdfUrl?: string;
  driveUrl?: string;
  url?: string;
  qrCodeData?: string;
  type?: string;
  category?: string;
  placementDetails?: { registrationUrl?: string };
} | null): string {
  if (!notice) return '';

  // 1. Google Drive explicit public URL
  if (notice.driveUrl && isValidPublicDocumentUrl(notice.driveUrl)) {
    return normalizeGoogleDriveUrl(notice.driveUrl);
  }

  // 2. Direct PDF URL from Supabase Storage or Google Drive (notice.pdfUrl)
  if (notice.pdfUrl && isValidPublicDocumentUrl(notice.pdfUrl)) {
    const trimmed = notice.pdfUrl.trim();
    if (isGoogleDriveUrl(trimmed)) {
      return normalizeGoogleDriveUrl(trimmed);
    }
    return trimmed;
  }

  // 3. Direct qrCodeData if it is a valid public document URL
  if (notice.qrCodeData && isValidPublicDocumentUrl(notice.qrCodeData)) {
    const trimmed = notice.qrCodeData.trim();
    if (isGoogleDriveUrl(trimmed)) {
      return normalizeGoogleDriveUrl(trimmed);
    }
    return trimmed;
  }

  // 4. Placement drive with a valid external registration portal URL
  if (notice.category === 'placement' && notice.placementDetails?.registrationUrl) {
    const regUrl = notice.placementDetails.registrationUrl.trim();
    if (isValidPublicDocumentUrl(regUrl)) {
      return regUrl;
    }
  }

  // 5. If no PDF is attached, DO NOT generate a QR that points to the Notice Board homepage!
  return '';
}
