import { Columns2, MoveHorizontal, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CompareLayerMode } from '../globe/marsLayerTypes';

interface SplitCompareOverlayProps {
  compareMode: CompareLayerMode;
  splitPosition: number;
  leftLabel: string;
  onSplitChange: (pos: number) => void;
  onCloseCompare: () => void;
}

const COMPARE_LABELS: Record<Exclude<CompareLayerMode, 'none'>, string> = {
  'ctx-grayscale': 'MRO CTX Grayscale (5 m/px)',
  'mola-relief': 'MOLA + HRSC Shaded Relief',
  elevation: 'MOLA Elevation Ramp',
  temperature: 'MGS TES Daytime Temp',
  radiation: 'RAD Shielding Model',
  water: 'Odyssey Hydration (wt% H₂O)',
};

export function SplitCompareOverlay({
  compareMode,
  splitPosition,
  leftLabel,
  onSplitChange,
  onCloseCompare,
}: SplitCompareOverlayProps) {
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e: PointerEvent) => {
      const w = window.innerWidth || 1;
      const frac = Math.max(0.12, Math.min(0.88, e.clientX / w));
      onSplitChange(frac);
    };
    const handleUp = () => setDragging(false);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragging, onSplitChange]);

  if (compareMode === 'none') return null;

  const pct = Math.round(splitPosition * 100);

  return (
    <>
      {/* Top Floating Split-Compare Banner */}
      <div className="pointer-events-auto fixed top-20 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 rounded-full border border-cyan-400/40 bg-[#0B0F17]/70 px-3.5 py-1.5 text-[11px] text-slate-100 backdrop-blur-xl shadow-2xl">
        <Columns2 className="h-3.5 w-3.5 shrink-0 text-cyan-300" aria-hidden="true" />
        <span className="whitespace-nowrap">
          <strong className="text-white">{leftLabel}</strong>
          <span className="mx-1.5 text-slate-500">|</span>
          <strong className="text-cyan-300">{COMPARE_LABELS[compareMode]}</strong>
        </span>
        <button
          type="button"
          onClick={onCloseCompare}
          aria-label="Exit split-screen compare"
          className="ml-1 flex h-5 w-5 items-center justify-center rounded-full bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white cursor-pointer"
        >
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      {/* Full-Height Vertical Swipe Divider */}
      <div
        style={{ left: `${pct}%` }}
        className="pointer-events-none fixed inset-y-0 z-10 -translate-x-1/2 flex items-center justify-center"
      >
        <div className="h-full w-0.5 bg-cyan-300/80 shadow-[0_0_12px_rgba(34,211,238,0.8)]" />
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setDragging(true);
          }}
          aria-label="Drag split-screen comparison divider"
          title="Drag left or right to compare layers"
          className="pointer-events-auto absolute flex h-10 w-10 items-center justify-center rounded-full border border-cyan-300/70 bg-[#0B0F17]/85 text-cyan-200 shadow-[0_0_20px_rgba(0,0,0,0.6)] backdrop-blur-md cursor-ew-resize hover:scale-105 transition-transform"
        >
          <MoveHorizontal className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
