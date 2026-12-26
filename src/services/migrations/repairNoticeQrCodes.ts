import { Notice } from '../../types';
import { isValidPublicDocumentUrl } from '../../utils/documentUrl';

export interface MigrationResult {
  totalNoticesChecked: number;
  noticesRepairedCount: number;
  repairedNotices: Array<{
    id: string;
    title: string;
    previousQrCodeData: string | undefined;
    newQrCodeData: string;
    pdfUrl: string;
    reason: string;
  }>;
}

/**
 * One-time migration to repair notices with missing, outdated, or mismatched qrCodeData.
 * Ensures:
 * 1. For every notice with a PDF attached (or type === 'pdf'), notice.qrCodeData === notice.pdfUrl.
 * 2. If notice.pdfUrl is empty but notice.driveUrl or notice.url contains an HTTP/HTTPS PDF link,
 *    it promotes that link to notice.pdfUrl and aligns qrCodeData.
 * 3. Does not alter registration form QR codes for non-PDF image/event notices.
 */
export function repairNoticeQrCodes(notices: Notice[]): { updatedNotices: Notice[]; result: MigrationResult } {
  const repairedNotices: MigrationResult['repairedNotices'] = [];

  const isRejectedUrl = (url: string | null | undefined): boolean => {
    if (!url || typeof url !== 'string') return false;
    const trimmed = url.trim();
    if (!trimmed) return false;
    return !isValidPublicDocumentUrl(trimmed);
  };

  const updatedNotices = notices.map((rawNotice) => {
    const notice = { ...rawNotice };
    let wasModified = false;
    let reason = '';
    const prevQr = notice.qrCodeData;

    // Reject invalid hosts in pdfUrl
    if (notice.pdfUrl && isRejectedUrl(notice.pdfUrl)) {
      notice.pdfUrl = '';
      wasModified = true;
      reason = 'Rejected invalid/forbidden pdfUrl host';
    }

    // Reject invalid hosts in qrCodeData
    if (notice.qrCodeData && isRejectedUrl(notice.qrCodeData)) {
      notice.qrCodeData = '';
      wasModified = true;
      reason = reason ? `${reason}; cleaned invalid qrCodeData` : 'Cleaned invalid qrCodeData host';
    }

    // Resolve effective PDF URL
    let effectivePdfUrl = (notice.pdfUrl && typeof notice.pdfUrl === 'string') ? notice.pdfUrl.trim() : '';

    if (!effectivePdfUrl && notice.driveUrl && typeof notice.driveUrl === 'string' && notice.driveUrl.trim() && !isRejectedUrl(notice.driveUrl)) {
      effectivePdfUrl = notice.driveUrl.trim();
      notice.pdfUrl = effectivePdfUrl;
      wasModified = true;
      reason = reason ? `${reason}; promoted driveUrl to pdfUrl` : 'Promoted driveUrl to pdfUrl';
    } else if (
      !effectivePdfUrl &&
      notice.type === 'pdf' &&
      notice.url &&
      typeof notice.url === 'string' &&
      (notice.url.startsWith('https://') || notice.url.startsWith('http://')) &&
      !isRejectedUrl(notice.url)
    ) {
      effectivePdfUrl = notice.url.trim();
      notice.pdfUrl = effectivePdfUrl;
      wasModified = true;
      reason = reason ? `${reason}; promoted url to pdfUrl` : 'Promoted url to pdfUrl';
    }

    // If PDF URL is present, enforce qrCodeData === pdfUrl
    if (effectivePdfUrl) {
      if (notice.qrCodeData !== effectivePdfUrl) {
        notice.qrCodeData = effectivePdfUrl;
        wasModified = true;
        reason = reason ? `${reason}; aligned qrCodeData to pdfUrl` : 'Aligned qrCodeData to match pdfUrl';
      }
    } else if (notice.type === 'pdf') {
      // PDF notice with no valid remote PDF URL attached - ensure empty rather than broken string
      if (notice.qrCodeData) {
        notice.qrCodeData = '';
        wasModified = true;
        reason = reason ? `${reason}; cleared stale qrCodeData on empty PDF` : 'Cleared stale qrCodeData on empty PDF';
      }
      if (notice.pdfUrl) {
        notice.pdfUrl = '';
      }
    }

    if (wasModified) {
      repairedNotices.push({
        id: notice.id,
        title: notice.title,
        previousQrCodeData: prevQr,
        newQrCodeData: notice.qrCodeData || '',
        pdfUrl: notice.pdfUrl || '',
        reason: reason || 'Repaired qrCodeData',
      });
    }

    return notice;
  });

  return {
    updatedNotices,
    result: {
      totalNoticesChecked: notices.length,
      noticesRepairedCount: repairedNotices.length,
      repairedNotices,
    },
  };
}
