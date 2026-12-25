import { Download } from 'lucide-react';
import { useState } from 'react';
import { ElevationProfileSample } from '../globe/marsTerrainProvider';
import { exportProfileToCsv } from '../utils/geoExport';
import { formatDistance, formatSurfaceElevation } from '../utils/marsMath';

interface ElevationProfileChartProps {
  samples: ElevationProfileSample[];
  title?: string;
  exportName?: string;
}

export function ElevationProfileChart({
  samples,
  title = 'Elevation Profile (1× True Datum)',
  exportName = 'mars-elevation-profile',
}: ElevationProfileChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (samples.length < 2) return null;

  const width = 300;
  const height = 96;
  const padL = 6;
  const padR = 6;
  const padT = 10;
  const padB = 14;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  let minElev = Infinity;
  let maxElev = -Infinity;
  for (const s of samples) {
    if (s.elevationMeters < minElev) minElev = s.elevationMeters;
    if (s.elevationMeters > maxElev) maxElev = s.elevationMeters;
  }
  const span = Math.max(20, maxElev - minElev);
  const totalDist = samples[samples.length - 1].distanceMeters || 1;
  const relief = maxElev - minElev;

  const points = samples.map((s, idx) => {
    const x = padL + (idx / (samples.length - 1)) * plotW;
    const y = padT + (1 - (s.elevationMeters - minElev) / span) * plotH;
    return { x, y, sample: s };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${points[points.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} L${points[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;
  const hasMdem = samples.some((s) => s.source === 'MDEM200M');

  return (
    <div className="rounded-xl border border-white/15 bg-white/[0.04] p-2.5 space-y-1.5 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-cyan-200">
          {title}
        </span>
        <button
          type="button"
          onClick={() => exportProfileToCsv(samples, exportName)}
          title="Export profile transect as CSV"
          className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium text-slate-200 hover:bg-white/15 hover:text-white cursor-pointer"
        >
          <Download className="h-2.5 w-2.5" aria-hidden="true" />
          <span>CSV</span>
        </button>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-24 select-none touch-none"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
          const idx = Math.round(frac * (points.length - 1));
          setHoverIdx(idx);
        }}
        onPointerLeave={() => setHoverIdx(null)}
        role="img"
        aria-label={`Elevation cross-section from ${formatSurfaceElevation(minElev)} to ${formatSurfaceElevation(maxElev)}`}
      >
        <defs>
          <linearGradient id="mars-elev-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0.05" />
          </linearGradient>
        </defs>
        <line
          x1={padL}
          y1={padT + plotH}
          x2={width - padR}
          y2={padT + plotH}
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="1"
        />
        <path d={areaPath} fill="url(#mars-elev-grad)" />
        <path d={linePath} fill="none" stroke="#38bdf8" strokeWidth="1.8" strokeLinejoin="round" />
        {activePoint && (
          <>
            <line
              x1={activePoint.x}
              y1={padT}
              x2={activePoint.x}
              y2={padT + plotH}
              stroke="rgba(251,191,36,0.75)"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
              r="3.2"
              fill="#fbbf24"
              stroke="#080c13"
              strokeWidth="1.2"
            />
          </>
        )}
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[10px] text-slate-300">
        {activePoint ? (
          <span className="text-amber-300">
            @{formatDistance(activePoint.sample.distanceMeters)}:{' '}
            {formatSurfaceElevation(activePoint.sample.elevationMeters, 1)}
          </span>
        ) : (
          <span>
            Min {formatSurfaceElevation(minElev, 0)} · Max {formatSurfaceElevation(maxElev, 0)}
          </span>
        )}
        <span className="text-slate-400">
          Relief {Math.round(relief).toLocaleString()} m · {hasMdem ? 'MDEM200M' : 'MOLA'}
        </span>
      </div>
    </div>
  );
}
