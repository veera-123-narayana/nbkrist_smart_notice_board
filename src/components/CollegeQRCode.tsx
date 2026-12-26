import { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { QrCode, ExternalLink } from 'lucide-react';
import { isValidPublicDocumentUrl, isGoogleDriveUrl, normalizeGoogleDriveUrl } from '../utils/documentUrl';

interface CollegeQRCodeProps {
  value?: string | null;
  size?: number;
}

export default function CollegeQRCode({ value, size = 100 }: CollegeQRCodeProps) {
  const [qrSrc, setQrSrc] = useState<string>('');
  const [hasError, setHasError] = useState(false);

  // Directly use the provided value (direct PDF storage, backend document, or Drive URL)
  // NEVER fall back to window.location, location.origin, localhost, blob:, data:, or bare homepages
  const rawTargetUrl = (value || '').trim();
  const hasValidPdfUrl = isValidPublicDocumentUrl(rawTargetUrl);
  const targetUrl = hasValidPdfUrl
    ? isGoogleDriveUrl(rawTargetUrl)
      ? normalizeGoogleDriveUrl(rawTargetUrl)
      : /^https?:\/\//i.test(rawTargetUrl)
        ? rawTargetUrl
        : `https://${rawTargetUrl}`
    : '';

  // Generate crisp local QR code whenever value or size updates
  useEffect(() => {
    let isMounted = true;
    setHasError(false);

    if (!hasValidPdfUrl || !targetUrl) {
      setQrSrc('');
      return;
    }

    // High resolution + generous quiet zone (margin: 2) for reliable scanning off screens
    QRCode.toDataURL(targetUrl, {
      width: Math.max(size * 2, 220),
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((dataUrl) => {
        if (isMounted) {
          setQrSrc(dataUrl);
        }
      })
      .catch((err) => {
        console.warn('Local QRCode generator warning, using fallback proxy:', err);
        if (isMounted) {
          setQrSrc(
            `https://api.qrserver.com/v1/create-qr-code/?size=${size * 2}x${size * 2}&color=0f172a&bgcolor=ffffff&qzone=2&data=${encodeURIComponent(
              targetUrl
            )}`
          );
        }
      });

    return () => {
      isMounted = false;
    };
  }, [targetUrl, size, hasValidPdfUrl]);

  const handleOpenLink = () => {
    if (!targetUrl) return;
    if (targetUrl.startsWith('http://') || targetUrl.startsWith('https://')) {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(targetUrl);
    }
  };

  // If pdfUrl is empty or invalid, hide the QR and show "No PDF attached"
  if (!hasValidPdfUrl || !targetUrl) {
    return (
      <div 
        style={{ width: size + 12, height: size + 24 }} 
        className="bg-slate-900/80 p-2 border border-dashed border-slate-700/80 rounded-md shadow-sm flex flex-col items-center justify-center text-center select-none"
        title="No PDF attached to this circular"
      >
        <div className="w-7 h-7 rounded-full bg-slate-800/80 flex items-center justify-center text-slate-500 mb-1">
          <QrCode className="w-4 h-4 opacity-50" />
        </div>
        <span className="text-[8px] font-mono font-bold text-slate-400 uppercase tracking-tight leading-tight">
          No PDF attached
        </span>
      </div>
    );
  }

  if (hasError) {
    return (
      <div 
        style={{ width: size + 12, height: size + 24 }} 
        className="bg-slate-900/80 p-2 border border-dashed border-slate-700/80 rounded-md shadow-sm flex flex-col items-center justify-center text-center select-none cursor-pointer"
        onClick={handleOpenLink}
        title="Click to open link directly"
      >
        <div className="w-7 h-7 rounded-full bg-slate-800/80 flex items-center justify-center text-slate-500 mb-1">
          <ExternalLink className="w-4 h-4 opacity-70" />
        </div>
        <span className="text-[8px] font-mono font-bold text-slate-300 uppercase tracking-tight leading-tight">
          CLICK TO OPEN
        </span>
        <span className="text-[7px] font-mono text-slate-500 uppercase mt-0.5">
          Direct Link
        </span>
      </div>
    );
  }

  return (
    <div 
      onClick={handleOpenLink}
      className="bg-white p-1.5 border border-slate-200/80 rounded-md shadow-sm transition-transform hover:scale-105 duration-200 flex flex-col items-center cursor-pointer group"
      title="Scan with smartphone camera or click to open notice"
    >
      {qrSrc ? (
        <img
          src={qrSrc}
          alt="Notice Scan QR Code"
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          crossOrigin={qrSrc.startsWith('http://') || qrSrc.startsWith('https://') ? 'anonymous' : undefined}
          onError={() => setHasError(true)}
          className="rounded"
        />
      ) : (
        <div style={{ width: size, height: size }} className="flex items-center justify-center bg-slate-100 rounded">
          <span className="w-4 h-4 border-2 border-slate-400 border-t-transparent rounded-full animate-spin" />
        </div>
      )}
      <div className="text-[8px] font-mono font-semibold text-slate-600 mt-1 select-none flex items-center gap-1 group-hover:text-indigo-600 transition-colors">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
        SCAN OR CLICK
      </div>
    </div>
  );
}
