import { Camera, Compass, FlaskConical, Info, Layers } from 'lucide-react';
import { useState } from 'react';
import { LayerProvenanceBadge, WorkspaceMode } from '../globe/marsLayerTypes';

interface WorkspaceModeBarProps {
  mode: WorkspaceMode;
  onChangeMode: (mode: WorkspaceMode) => void;
  provenanceBadges: LayerProvenanceBadge[];
}

const MODE_OPTIONS: Array<{
  id: WorkspaceMode;
  label: string;
  shortLabel: string;
  icon: typeof Compass;
  description: string;
}> = [
  {
    id: 'explore',
    label: 'Explore',
    shortLabel: 'Explore',
    icon: Compass,
    description: 'Guided fly-to stories, natural-color vs. enhanced views, and missions',
  },
  {
    id: 'study',
    label: 'Study Lab',
    shortLabel: 'Lab',
    icon: FlaskConical,
    description: 'Measurements, elevation profiles, Earth scale anchors, and hypothesis sandboxes',
  },
  {
    id: 'gis',
    label: 'GIS & Analysis',
    shortLabel: 'GIS',
    icon: Layers,
    description: 'Composable layers, instrument footprints, split-screen compare, and GeoJSON/CSV',
  },
  {
    id: 'ground',
    label: 'Ground View',
    shortLabel: 'Ground',
    icon: Camera,
    description: 'Surface-level rover and lander 360° panoramas anchored to terrain context',
  },
];

const TONE_CLASSES: Record<LayerProvenanceBadge['tone'], string> = {
  observed: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
  enhanced: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
  model: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
  synthetic: 'border-purple-400/40 bg-purple-500/15 text-purple-200',
};

export function WorkspaceModeBar({
  mode,
  onChangeMode,
  provenanceBadges,
}: WorkspaceModeBarProps) {
  const [showProvenanceDetail, setShowProvenanceDetail] = useState(false);

  return (
    <div className="pointer-events-none fixed top-3 left-1/2 -translate-x-1/2 sm:top-4 z-30 hidden md:flex flex-col items-center gap-1.5">
      <div
        role="tablist"
        aria-label="Workspace mode switcher"
        className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-white/20 bg-[#0B0F17]/60 p-1 backdrop-blur-xl shadow-[0_14px_40px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.12)]"
      >
        {MODE_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              title={opt.description}
              onClick={() => onChangeMode(opt.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                active
                  ? 'bg-white text-slate-950 font-semibold shadow-sm'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Data Hygiene & Provenance Honesty Strip */}
      {provenanceBadges.length > 0 && (
        <div className="pointer-events-auto relative flex flex-wrap items-center justify-center gap-1">
          {provenanceBadges.slice(0, 3).map((badge) => (
            <button
              key={badge.label}
              type="button"
              onClick={() => setShowProvenanceDetail((v) => !v)}
              title={badge.detail}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono-tabular text-[9px] font-semibold tracking-wider backdrop-blur-md cursor-pointer transition-opacity hover:opacity-100 ${TONE_CLASSES[badge.tone]}`}
            >
              <Info className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              <span>{badge.label}</span>
            </button>
          ))}

          {showProvenanceDetail && (
            <div className="absolute top-6 z-40 w-[26rem] rounded-2xl border border-white/20 bg-[#0B0F17]/90 p-3 text-left shadow-2xl backdrop-blur-xl space-y-2">
              <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                <span className="font-display text-[11px] font-bold uppercase tracking-wider text-white">
                  Active Data Provenance
                </span>
                <button
                  type="button"
                  onClick={() => setShowProvenanceDetail(false)}
                  className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
              <ul className="space-y-1.5 text-[11px]">
                {provenanceBadges.map((b) => (
                  <li key={b.label} className="space-y-0.5">
                    <span className="font-mono-tabular text-[10px] font-semibold text-white">
                      {b.label}
                    </span>
                    <p className="text-slate-300 leading-snug">{b.detail}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
