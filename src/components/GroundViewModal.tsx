import { Camera, ChevronLeft, ChevronRight, Compass, Globe, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { GROUND_VIEW_SITES } from '../globe/marsGuidesAndAnchors';

interface GroundViewModalProps {
  open: boolean;
  selectedTargetId: string | null;
  onSelectSiteTarget: (targetId: string) => void;
  onReturnToOrbit: () => void;
}

export function GroundViewModal({
  open,
  selectedTargetId,
  onSelectSiteTarget,
  onReturnToOrbit,
}: GroundViewModalProps) {
  const matchedIdx = GROUND_VIEW_SITES.findIndex((s) => s.targetId === selectedTargetId);
  const [siteIdx, setSiteIdx] = useState<number>(matchedIdx >= 0 ? matchedIdx : 0);
  const [panPct, setPanPct] = useState<number>(50);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    if (matchedIdx >= 0) {
      setSiteIdx(matchedIdx);
      setPanPct(50);
      setImgError(false);
    }
  }, [matchedIdx]);

  if (!open) return null;

  const site = GROUND_VIEW_SITES[siteIdx] ?? GROUND_VIEW_SITES[0];
  const azimuthDeg = Math.round((panPct / 100) * 360) % 360;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Ground View: ${site.name}`}
      className="pointer-events-auto fixed inset-0 z-40 flex flex-col bg-black/95 text-slate-100"
    >
      {/* Top Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/15 bg-[#0B0F17]/90 px-4 py-3 backdrop-blur-xl">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-orange-400/40 bg-orange-500/15 text-orange-300">
            <Camera className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-orange-300">
              <span>Ground View · Surface Panorama</span>
              <span className="text-slate-500">·</span>
              <span className="text-slate-300">{site.mission}</span>
            </div>
            <h2 className="truncate font-display text-sm sm:text-base font-bold text-white">
              {site.name}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.04] p-1">
            {GROUND_VIEW_SITES.map((s, idx) => (
              <button
                key={s.targetId}
                type="button"
                onClick={() => {
                  setSiteIdx(idx);
                  setPanPct(50);
                  setImgError(false);
                  onSelectSiteTarget(s.targetId);
                }}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  idx === siteIdx
                    ? 'bg-orange-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {s.mission.replace('NASA ', '').replace('Mars 2020 ', '').replace('MSL ', '').replace('MER-B ', '')}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onReturnToOrbit}
            className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/25 cursor-pointer"
          >
            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Return to Orbit</span>
          </button>

          <button
            type="button"
            onClick={onReturnToOrbit}
            aria-label="Close Ground View"
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Interactive Panoramic Viewport */}
      <div className="relative flex-1 min-h-0 overflow-hidden bg-[#120b07]">
        {!imgError ? (
          <img
            src={site.panoramaUrl}
            alt={`${site.name} 360 degree Mars surface panorama`}
            onError={() => setImgError(true)}
            style={{ objectPosition: `${panPct}% 55%` }}
            className="h-full w-full object-cover transition-[object-position] duration-150 select-none"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center">
            <p className="text-sm font-semibold text-amber-300">
              Surface panorama unavailable offline or blocked by network.
            </p>
            <p className="max-w-md text-xs text-slate-400">{site.description}</p>
          </div>
        )}

        {/* Top-Center Azimuth Compass Tape */}
        <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full border border-white/20 bg-black/65 px-4 py-1.5 font-mono-tabular text-xs text-white backdrop-blur-md">
          <Compass className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
          <span>AZIMUTH {String(azimuthDeg).padStart(3, '0')}°</span>
          <span className="text-slate-500">·</span>
          <span className="text-cyan-200">{site.locationLabel}</span>
        </div>

        {/* Azimuth Marker Chips */}
        <div className="pointer-events-none absolute bottom-24 inset-x-4 flex flex-wrap items-center justify-center gap-2">
          {site.headingMarkers.map((m) => (
            <button
              key={m.label}
              type="button"
              onClick={() => setPanPct((m.azimuthDeg / 360) * 100)}
              className="pointer-events-auto rounded-full border border-white/25 bg-black/65 px-3 py-1 text-[11px] font-medium text-slate-100 backdrop-blur-md hover:border-orange-400/70 hover:text-orange-200 cursor-pointer"
            >
              {m.azimuthDeg}° · {m.label}
            </button>
          ))}
        </div>

        {/* Left / Right Quick Pan Controls */}
        <button
          type="button"
          onClick={() => setPanPct((p) => (p - 12 + 100) % 100)}
          aria-label="Pan panorama left"
          className="absolute left-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white backdrop-blur-md hover:bg-black/80 cursor-pointer"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setPanPct((p) => (p + 12) % 100)}
          aria-label="Pan panorama right"
          className="absolute right-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/60 text-white backdrop-blur-md hover:bg-black/80 cursor-pointer"
        >
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Bottom Scrubber & Provenance Credit */}
      <footer className="shrink-0 border-t border-white/15 bg-[#0B0F17]/95 px-4 py-3 backdrop-blur-xl space-y-2">
        <div className="flex items-center gap-3">
          <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">360° Pan</span>
          <input
            type="range"
            min={0}
            max={100}
            step={0.5}
            value={panPct}
            onChange={(e) => setPanPct(Number(e.target.value))}
            aria-label="Pan surface panorama horizontally"
            className="flex-1 cursor-pointer accent-orange-400"
          />
          <span className="font-mono-tabular text-[11px] text-orange-300 shrink-0">
            {azimuthDeg}°
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
          <p className="max-w-3xl">{site.description}</p>
          <span className="font-mono-tabular text-[10px] text-slate-400">{site.credit}</span>
        </div>
      </footer>
    </div>
  );
}
