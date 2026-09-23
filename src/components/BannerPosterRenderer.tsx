import React from 'react';
import { Notice } from '../types';
import { NbkristLogo } from './NbkristLogo';
import { Calendar, Clock, MapPin, Briefcase, Award, CheckCircle2, QrCode } from 'lucide-react';

interface BannerPosterRendererProps {
  notice: Partial<Notice>;
  className?: string;
  isInteractivePreview?: boolean;
}

export const BannerPosterRenderer: React.FC<BannerPosterRendererProps> = ({
  notice,
  className = '',
  isInteractivePreview = false,
}) => {
  // If notice has an uploaded flyer image URL
  if (notice.imageUrl) {
    return (
      <div className={`w-full h-full rounded-xl overflow-hidden relative flex flex-col justify-between text-white bg-black/40 animate-fade-zoom border border-white/10 shadow-2xl ${className}`}>
        {/* Ambient background blur using the image itself */}
        <div
          className="absolute inset-0 bg-cover bg-center filter blur-xl opacity-30 select-none scale-110 pointer-events-none"
          style={{ backgroundImage: `url(${notice.imageUrl})` }}
        />

        {/* Centered Image Showcase */}
        <div className="flex-1 w-full h-full flex items-center justify-center p-3 relative z-10 overflow-hidden">
          <img
            src={notice.imageUrl}
            alt={notice.title || 'Flyer'}
            referrerPolicy="no-referrer"
            className="max-h-full max-w-full object-contain rounded-lg shadow-xl border border-white/10"
          />
        </div>

        {/* Info Overlay Panel */}
        <div className="p-3.5 bg-slate-950/85 backdrop-blur-md border-t border-white/10 relative z-10 flex justify-between items-center gap-3">
          <div className="text-left overflow-hidden">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[9px] font-mono font-bold text-cyan-400 bg-cyan-950/60 px-2 py-0.5 rounded border border-cyan-800/40 uppercase inline-block">
                {notice.category || 'circular'}
              </span>
              <span className="text-[10px] text-slate-300 font-mono">
                Target: {notice.department?.join(', ') || 'ALL'}
              </span>
            </div>
            <h4 className="text-[13px] md:text-[15px] font-black text-white tracking-tight truncate">
              {notice.title || 'Untitled Circular Flyer'}
            </h4>
          </div>
          <div className="shrink-0 text-right text-[10px] font-mono text-slate-400">
            <span className="block font-semibold text-white">ISSUED BY</span>
            {(notice.uploadedBy || 'Administration').slice(0, 22)}
          </div>
        </div>
      </div>
    );
  }

  // Resolve template design settings
  const templateDesign = notice.templateDesign;
  const layoutStyle = templateDesign?.layoutStyle || (notice.category === 'placement' ? 'split-card' : 'hero-banner');
  
  // Default gradient styling based on category or predefined url
  let bgGradient = templateDesign?.themeGradient;
  if (!bgGradient) {
    if (notice.url === 'placement_drive' || notice.category === 'placement') {
      bgGradient = 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #172554 100%)';
    } else if (notice.url === 'conference_banner' || notice.category === 'event') {
      bgGradient = 'linear-gradient(135deg, #022c22 0%, #064e3b 50%, #0f766e 100%)';
    } else if (notice.url === 'mech_auto_expo_banner') {
      bgGradient = 'linear-gradient(135deg, #450a0a 0%, #7f1d1d 50%, #1e1b4b 100%)';
    } else if (notice.category === 'exam') {
      bgGradient = 'linear-gradient(135deg, #020617 0%, #0f172a 60%, #1e293b 100%)';
    } else {
      bgGradient = 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 60%, #172554 100%)';
    }
  }

  const badgeText = templateDesign?.badgeText || (
    notice.category === 'placement' ? 'CAMPUS RECRUITMENT 2026' :
    notice.category === 'event' ? 'COLLEGE EVENT / SYMPOSIUM' :
    notice.category === 'exam' ? 'AUTONOMOUS EXAMINATIONS' :
    notice.category === 'timetable' ? 'ACADEMIC TIMETABLE' : 'OFFICIAL NOTIFICATION'
  );

  const badgeIcon = templateDesign?.badgeIcon || (
    notice.category === 'placement' ? '🎓' :
    notice.category === 'event' ? '⚡' :
    notice.category === 'exam' ? '📝' :
    notice.category === 'timetable' ? '📅' : '🏛️'
  );

  const placement = notice.placementDetails;
  const hasPlacementDetails = notice.category === 'placement' || !!placement;
  const customFields = notice.customFields?.filter(f => f.label.trim() && f.value.trim()) || [];

  return (
    <div
      className={`w-full h-full rounded-xl p-5 md:p-6 border border-white/15 flex flex-col justify-between text-white shadow-2xl relative overflow-hidden group select-none ${className}`}
      style={{ background: bgGradient }}
    >
      {/* Subtle background glow effect */}
      <div className="absolute -top-24 -right-24 w-64 h-64 bg-white/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header Badge & Institutional Crest */}
      <div className="flex justify-between items-center border-b border-white/10 pb-3 relative z-10">
        <div className="flex items-center gap-2.5">
          <NbkristLogo className="w-8 h-8 md:w-9 md:h-9 shadow-md" variant="badge" />
          <div>
            <div className="inline-flex items-center gap-1.5 bg-white/10 border border-white/20 text-white text-[10px] md:text-xs font-mono font-bold px-2.5 py-0.5 rounded-full backdrop-blur-sm shadow-sm">
              <span>{badgeIcon}</span>
              <span className="tracking-wide uppercase">{badgeText}</span>
            </div>
            <span className="hidden sm:inline-block text-[10px] text-slate-300 font-mono ml-2">
              N.B.K.R.I.S.T. (AUTONOMOUS)
            </span>
          </div>
        </div>
        <div className="text-right">
          <span className="text-[10px] font-mono text-slate-300 bg-black/30 px-2 py-0.5 rounded border border-white/10">
            {new Date(notice.createdAt || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          </span>
        </div>
      </div>

      {/* Main Content Body */}
      <div className="my-auto py-3 space-y-3 relative z-10 overflow-y-auto max-h-[380px] scrollbar-none">
        
        {/* Recruiter / Company Subheading if Placement */}
        {hasPlacementDetails && placement?.companyName && (
          <div className="flex items-center gap-2 text-xs font-bold text-amber-300 tracking-wide uppercase">
            <Briefcase className="w-3.5 h-3.5 text-amber-400" />
            <span>{placement.companyName}</span>
            {placement.role && (
              <span className="text-slate-300 font-normal">({placement.role})</span>
            )}
          </div>
        )}

        {/* Announcement Heading */}
        <h3 className="text-lg sm:text-2xl md:text-3xl font-extrabold tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-white via-slate-100 to-slate-300 leading-snug">
          {notice.title || 'Untitled College Announcement'}
        </h3>

        {/* Description / Announcement Body */}
        {notice.description ? (
          <p className="text-xs sm:text-[13px] md:text-sm text-slate-200 leading-relaxed font-normal bg-black/20 p-3 rounded-lg border border-white/5 backdrop-blur-xs">
            {notice.description}
          </p>
        ) : (
          <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed max-w-xl">
            Important institutional notification from N.B.K.R. Institute of Science & Technology. Review details below or scan QR for instructions.
          </p>
        )}

        {/* Placement & Recruitment Details Cards */}
        {hasPlacementDetails && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
            {/* CTC Package */}
            {placement?.packageCtc && (
              <div className="bg-white/5 border border-emerald-500/30 rounded-lg p-2 text-center backdrop-blur-sm">
                <p className="text-[8px] sm:text-[9px] text-emerald-400 font-mono font-bold uppercase flex items-center justify-center gap-1">
                  <Award className="w-2.5 h-2.5" /> CTC PACKAGE
                </p>
                <p className="text-xs sm:text-sm font-black text-emerald-300 truncate mt-0.5">
                  {placement.packageCtc}
                </p>
              </div>
            )}

            {/* Application Start Date */}
            {placement?.applicationStartDate && (
              <div className="bg-white/5 border border-blue-500/30 rounded-lg p-2 text-center backdrop-blur-sm">
                <p className="text-[8px] sm:text-[9px] text-blue-400 font-mono font-bold uppercase flex items-center justify-center gap-1">
                  <Calendar className="w-2.5 h-2.5" /> START DATE
                </p>
                <p className="text-xs sm:text-sm font-bold text-blue-200 truncate mt-0.5">
                  {placement.applicationStartDate}
                </p>
              </div>
            )}

            {/* Application End Date / Deadline */}
            {placement?.applicationEndDate && (
              <div className="bg-white/5 border border-rose-500/30 rounded-lg p-2 text-center backdrop-blur-sm">
                <p className="text-[8px] sm:text-[9px] text-rose-400 font-mono font-bold uppercase flex items-center justify-center gap-1">
                  <Clock className="w-2.5 h-2.5" /> LAST DATE
                </p>
                <p className="text-xs sm:text-sm font-bold text-rose-300 truncate mt-0.5">
                  {placement.applicationEndDate}
                </p>
              </div>
            )}

            {/* Drive / Interview Date */}
            {placement?.driveDate && (
              <div className="bg-white/5 border border-amber-500/30 rounded-lg p-2 text-center backdrop-blur-sm">
                <p className="text-[8px] sm:text-[9px] text-amber-400 font-mono font-bold uppercase flex items-center justify-center gap-1">
                  <Briefcase className="w-2.5 h-2.5" /> DRIVE DATE
                </p>
                <p className="text-xs sm:text-sm font-bold text-amber-200 truncate mt-0.5">
                  {placement.driveDate}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Eligibility & Venue Row */}
        {hasPlacementDetails && (placement?.eligibilityCriteria || placement?.venue) && (
          <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-mono">
            {placement?.eligibilityCriteria && (
              <div className="flex items-center gap-1.5 bg-white/10 px-2.5 py-1 rounded border border-white/15 text-slate-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="truncate"><strong>Eligibility:</strong> {placement.eligibilityCriteria}</span>
              </div>
            )}
            {placement?.venue && (
              <div className="flex items-center gap-1.5 bg-white/10 px-2.5 py-1 rounded border border-white/15 text-slate-200">
                <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate"><strong>Venue:</strong> {placement.venue}</span>
              </div>
            )}
          </div>
        )}

        {/* Custom Headings / Custom Fields Grid */}
        {customFields.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            {customFields.map((field, idx) => (
              <div key={idx} className="bg-white/5 border border-white/10 rounded-lg px-2.5 py-1.5 flex items-center justify-between text-xs backdrop-blur-xs">
                <span className="font-mono text-[10px] text-slate-300 font-bold uppercase tracking-wider">
                  {field.label}:
                </span>
                <span className="font-semibold text-white ml-2 truncate text-right">
                  {field.value}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Footer Info & Action Bar */}
      <div className="flex justify-between items-end border-t border-white/10 pt-3 relative z-10">
        <div>
          <p className="text-[8px] sm:text-[9px] text-slate-400 font-mono uppercase tracking-wider">AUTHORIZED ISSUANCE</p>
          <p className="text-[10px] sm:text-xs font-semibold text-slate-200">
            {notice.uploadedBy || 'Super Admin'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="text-right">
            <p className="text-[8px] sm:text-[9px] text-slate-400 font-mono uppercase tracking-wider">DISPLAY SCREENS</p>
            <p className="text-[10px] sm:text-xs font-semibold text-cyan-300 font-mono">
              {notice.department && notice.department.includes('ALL') ? 'All Departments' : notice.department?.join(', ') || 'ALL'}
            </p>
          </div>

          {hasPlacementDetails ? (
            <div className="bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-bold text-[9px] sm:text-[10px] px-3 py-1.5 rounded uppercase tracking-wider shadow-md animate-pulse shrink-0">
              Apply on Portal
            </div>
          ) : (
            <div className="bg-white/10 border border-white/20 text-white font-mono text-[9px] px-2.5 py-1 rounded shrink-0">
              Notice #{notice.id ? notice.id.slice(0, 8) : '2026'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BannerPosterRenderer;
