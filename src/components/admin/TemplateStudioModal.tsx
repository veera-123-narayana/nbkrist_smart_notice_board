import React, { useState } from 'react';
import { Notice } from '../../types';
import { PREDEFINED_TEMPLATES, BANNER_THEMES, PredefinedTemplate } from '../../data/templatePresets';
import { BannerPosterRenderer } from '../BannerPosterRenderer';
import { 
  Sparkles, 
  Palette, 
  ExternalLink, 
  Check, 
  Layers, 
  Briefcase, 
  Calendar, 
  FileText, 
  UploadCloud,
  ChevronRight,
  Info
} from 'lucide-react';

interface TemplateStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentNotice: Partial<Notice>;
  onApplyTemplate: (updatedNotice: Partial<Notice>) => void;
  onUploadFlyerImage?: (file: File) => void;
}

export const TemplateStudioModal: React.FC<TemplateStudioModalProps> = ({
  isOpen,
  onClose,
  currentNotice,
  onApplyTemplate,
  onUploadFlyerImage,
}) => {
  if (!isOpen) return null;

  const [activeTab, setActiveTab] = useState<'presets' | 'custom' | 'canva'>('presets');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');
  
  // Working draft notice state for studio live customization
  const [studioNotice, setStudioNotice] = useState<Partial<Notice>>({
    ...currentNotice,
    templateDesign: {
      themeGradient: currentNotice.templateDesign?.themeGradient || BANNER_THEMES[0].gradient,
      accentColor: currentNotice.templateDesign?.accentColor || BANNER_THEMES[0].accentColor,
      badgeText: currentNotice.templateDesign?.badgeText || 'CAMPUS RECRUITMENT 2026',
      badgeIcon: currentNotice.templateDesign?.badgeIcon || '🎓',
      layoutStyle: currentNotice.templateDesign?.layoutStyle || 'split-card',
    },
  });

  const filteredTemplates = selectedCategoryFilter === 'all'
    ? PREDEFINED_TEMPLATES
    : PREDEFINED_TEMPLATES.filter(t => t.category === selectedCategoryFilter);

  const handleSelectPreset = (template: PredefinedTemplate) => {
    setStudioNotice(prev => ({
      ...prev,
      title: template.title,
      description: template.description,
      category: template.category,
      templateDesign: {
        templateId: template.id,
        themeGradient: template.themeGradient,
        accentColor: template.accentColor,
        badgeText: template.badge,
        badgeIcon: template.badgeIcon,
        layoutStyle: template.layoutStyle,
      },
      placementDetails: template.placementDetails ? { ...template.placementDetails } : prev.placementDetails,
      customFields: template.customFields ? [...template.customFields] : prev.customFields,
      imageUrl: '', // Clear custom uploaded image to reveal template
    }));
  };

  const handleApply = () => {
    onApplyTemplate(studioNotice);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-gradient-to-br from-indigo-500/20 to-blue-500/20 border border-indigo-500/30 text-indigo-400">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                Digital Banner & Poster Studio
                <span className="text-[10px] font-mono bg-indigo-950 text-indigo-300 border border-indigo-800/50 px-2 py-0.5 rounded-full">
                  Canva & Institutional Presets
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Design high-fidelity smart banner posters for digital kiosk displays
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white px-2.5 py-1.5 rounded-lg hover:bg-slate-800 transition text-xs font-mono font-bold"
          >
            [ESC / CLOSE]
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-slate-800 px-6 bg-slate-950/30 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('presets')}
            className={`py-3 px-3 text-xs font-bold border-b-2 transition flex items-center gap-2 ${
              activeTab === 'presets'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>1. Predefined Templates Library ({PREDEFINED_TEMPLATES.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('custom')}
            className={`py-3 px-3 text-xs font-bold border-b-2 transition flex items-center gap-2 ${
              activeTab === 'custom'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <Palette className="w-4 h-4" />
            <span>2. Visual Studio Customizer</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('canva')}
            className={`py-3 px-3 text-xs font-bold border-b-2 transition flex items-center gap-2 ${
              activeTab === 'canva'
                ? 'border-indigo-500 text-indigo-400'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <ExternalLink className="w-4 h-4" />
            <span>3. Design in Canva (Online)</span>
          </button>
        </div>

        {/* Studio Content Body (Split: Left Controls, Right Live Preview) */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          
          {/* Left Controls Pane */}
          <div className="lg:col-span-6 p-5 overflow-y-auto border-r border-slate-800 space-y-4">
            
            {/* TAB 1: PREDEFINED TEMPLATES */}
            {activeTab === 'presets' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-slate-400 uppercase">
                    Select Template Category:
                  </span>
                  <div className="flex gap-1">
                    {[
                      { id: 'all', label: 'All' },
                      { id: 'placement', label: 'Placements' },
                      { id: 'event', label: 'Events' },
                      { id: 'exam', label: 'Exams' },
                      { id: 'circular', label: 'Circulars' },
                    ].map(cat => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSelectedCategoryFilter(cat.id)}
                        className={`text-[11px] px-2 py-1 rounded font-semibold transition ${
                          selectedCategoryFilter === cat.id
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 max-h-[50vh] overflow-y-auto pr-1">
                  {filteredTemplates.map(template => {
                    const isSelected = studioNotice.templateDesign?.templateId === template.id || studioNotice.title === template.title;
                    return (
                      <div
                        key={template.id}
                        onClick={() => handleSelectPreset(template)}
                        className={`p-3.5 rounded-xl border transition cursor-pointer flex items-start justify-between gap-3 ${
                          isSelected
                            ? 'bg-indigo-950/40 border-indigo-500 shadow-md ring-1 ring-indigo-500/50'
                            : 'bg-slate-950/50 border-slate-800 hover:border-slate-700 hover:bg-slate-900'
                        }`}
                      >
                        <div className="space-y-1 overflow-hidden">
                          <div className="flex items-center gap-2">
                            <span className="text-base">{template.badgeIcon}</span>
                            <span className="text-[10px] font-mono font-bold text-indigo-300 bg-indigo-950/60 px-2 py-0.5 rounded border border-indigo-800/40 uppercase">
                              {template.categoryLabel}
                            </span>
                            {isSelected && (
                              <span className="text-[9px] font-mono font-bold text-emerald-400 bg-emerald-950 px-1.5 py-0.5 rounded flex items-center gap-1">
                                <Check className="w-2.5 h-2.5" /> ACTIVE
                              </span>
                            )}
                          </div>
                          <h4 className="text-xs font-bold text-white truncate">
                            {template.name}
                          </h4>
                          <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                            {template.description}
                          </p>
                        </div>
                        <div
                          className="w-10 h-10 rounded-lg shrink-0 border border-white/20 shadow-inner flex items-center justify-center text-xs"
                          style={{ background: template.themeGradient }}
                        >
                          {template.badgeIcon}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAB 2: VISUAL STUDIO CUSTOMIZER */}
            {activeTab === 'custom' && (
              <div className="space-y-4">
                
                {/* Background Themes */}
                <div>
                  <label className="block text-xs font-mono text-slate-400 mb-2">
                    Background Color Gradient Theme:
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {BANNER_THEMES.map(theme => (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => {
                          setStudioNotice(prev => ({
                            ...prev,
                            templateDesign: {
                              ...prev.templateDesign,
                              themeGradient: theme.gradient,
                              accentColor: theme.accentColor,
                            }
                          }));
                        }}
                        className={`p-2.5 rounded-lg border text-left flex items-center gap-2 transition ${
                          studioNotice.templateDesign?.themeGradient === theme.gradient
                            ? 'border-indigo-400 ring-1 ring-indigo-400 bg-slate-800'
                            : 'border-slate-800 bg-slate-950/40 hover:bg-slate-900'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-full shrink-0 border border-white/20"
                          style={{ background: theme.gradient }}
                        />
                        <span className="text-[11px] font-medium text-slate-300 truncate">
                          {theme.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Badge Text & Icon */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="block text-xs font-mono text-slate-400 mb-1">
                      Header Badge Text:
                    </label>
                    <input
                      type="text"
                      value={studioNotice.templateDesign?.badgeText || ''}
                      onChange={e => {
                        const val = e.target.value;
                        setStudioNotice(prev => ({
                          ...prev,
                          templateDesign: { ...prev.templateDesign, badgeText: val }
                        }));
                      }}
                      className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500 font-mono"
                      placeholder="e.g. CAMPUS RECRUITMENT 2026"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono text-slate-400 mb-1">
                      Badge Icon:
                    </label>
                    <select
                      value={studioNotice.templateDesign?.badgeIcon || '🎓'}
                      onChange={e => {
                        const val = e.target.value;
                        setStudioNotice(prev => ({
                          ...prev,
                          templateDesign: { ...prev.templateDesign, badgeIcon: val }
                        }));
                      }}
                      className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none"
                    >
                      <option value="🎓">🎓 Graduate</option>
                      <option value="💼">💼 Corporate</option>
                      <option value="⚡">⚡ Tech / Fest</option>
                      <option value="⚙️">⚙️ Engineering</option>
                      <option value="📝">📝 Exam</option>
                      <option value="🏛️">🏛️ Institutional</option>
                      <option value="📢">📢 Announcement</option>
                      <option value="🏆">🏆 Trophy / Award</option>
                    </select>
                  </div>
                </div>

                {/* Quick edit title & description in studio */}
                <div className="space-y-2 pt-1 border-t border-slate-800">
                  <div>
                    <label className="block text-xs font-mono text-slate-400 mb-1">
                      Headline / Announcement Title:
                    </label>
                    <input
                      type="text"
                      value={studioNotice.title || ''}
                      onChange={e => setStudioNotice({ ...studioNotice, title: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      placeholder="Headline text..."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-mono text-slate-400 mb-1">
                      Description / Body:
                    </label>
                    <textarea
                      rows={3}
                      value={studioNotice.description || ''}
                      onChange={e => setStudioNotice({ ...studioNotice, description: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded p-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-indigo-500 leading-relaxed"
                      placeholder="Provide descriptive details..."
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: DESIGN IN CANVA */}
            {activeTab === 'canva' && (
              <div className="space-y-4">
                <div className="p-4 bg-gradient-to-br from-indigo-950/40 via-purple-950/30 to-slate-900 border border-indigo-500/30 rounded-xl space-y-3">
                  <div className="flex items-center gap-2 text-indigo-300 font-bold text-sm">
                    <Palette className="w-5 h-5 text-indigo-400" />
                    <span>Create Custom Banners with Canva</span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    You can design custom flyers, college posters, or recruitment slates using Canva's web editor, export as PNG/JPG, and display it on NBKRIST smart kiosks.
                  </p>
                  
                  <div className="flex flex-wrap gap-2 pt-1">
                    <a
                      href="https://www.canva.com/create/banners/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-lg text-xs font-bold shadow-md transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Canva Banner Studio</span>
                    </a>
                    <a
                      href="https://www.canva.com/create/posters/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold border border-slate-700 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Canva Posters</span>
                    </a>
                  </div>
                </div>

                <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
                  <h5 className="text-xs font-mono font-bold text-slate-300 uppercase">
                    Step 2: Upload Your Downloaded Canva Graphic
                  </h5>
                  <p className="text-[11px] text-slate-400">
                    Once you save your banner from Canva, upload it here to immediately preview and link it to this notice.
                  </p>
                  
                  <label className="border border-dashed border-slate-700 hover:border-indigo-400 bg-slate-900/60 rounded-xl p-5 flex flex-col items-center justify-center cursor-pointer transition group">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (file) {
                          if (onUploadFlyerImage) {
                            onUploadFlyerImage(file);
                          }
                          const url = URL.createObjectURL(file);
                          setStudioNotice(prev => ({
                            ...prev,
                            imageUrl: url,
                          }));
                        }
                      }}
                    />
                    <UploadCloud className="w-8 h-8 text-slate-500 group-hover:text-indigo-400 transition mb-2" />
                    <span className="text-xs font-bold text-slate-300">
                      Click or Drag to Upload Canva Image (.PNG / .JPG)
                    </span>
                    <span className="text-[10px] text-slate-500 mt-1">
                      Instantly previews in the Kiosk simulator on the right
                    </span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Right Live Preview Pane */}
          <div className="lg:col-span-6 p-5 bg-slate-950/70 flex flex-col justify-between overflow-hidden">
            <div className="space-y-2 flex-1 flex flex-col">
              <div className="flex items-center justify-between pb-1">
                <span className="text-[10px] font-mono text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Live Digital Kiosk Preview (Real-Time)
                </span>
                <span className="text-[9px] font-mono text-slate-500">
                  {studioNotice.imageUrl ? 'Mode: Image Flyer' : 'Mode: Styled Vector Canvas'}
                </span>
              </div>

              {/* Rendered Poster in Kiosk Frame */}
              <div className="flex-1 w-full flex items-center justify-center p-1 bg-black/40 rounded-xl border border-slate-800/80 overflow-hidden min-h-[360px]">
                <BannerPosterRenderer
                  notice={studioNotice}
                  className="max-h-[370px]"
                  isInteractivePreview={true}
                />
              </div>
            </div>

            {/* Bottom Action Buttons */}
            <div className="flex items-center justify-between pt-4 border-t border-slate-800/80 mt-3">
              <span className="text-[11px] text-slate-400 font-mono">
                Click Apply to load this design into your notice
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApply}
                  className="px-5 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 transition flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Apply Design to Notice</span>
                </button>
              </div>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};

export default TemplateStudioModal;
