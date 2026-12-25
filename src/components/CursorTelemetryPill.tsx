import { Sun, Mountain } from 'lucide-react';
import { useEffect, useState } from 'react';
import { VerticalExaggeration } from '../globe/marsLayerTypes';
import { formatSurfaceElevation } from '../utils/marsMath';

export interface CursorTelemetry {
  latDeg: number;
  lonDeg: number;
  elevationMeters: number;
}

export interface CameraTelemetry {
  altitudeAboveEllipsoidMeters: number;
  metersPerPixel: number;
  tiltDeg: number;
}

interface CursorTelemetryPillProps {
  telemetry: CursorTelemetry | null;
  cameraTelemetry: CameraTelemetry | null;
  renderProgress?: number | null;
  verticalExaggeration: VerticalExaggeration;
  onChangeVerticalExaggeration: (ve: VerticalExaggeration) => void;
  sunAzimuthDeg: number | null;
  onChangeSunAzimuthDeg: (az: number | null) => void;
  temperatureLs: number;
}

const JULIAN_DATE_UNIX_EPOCH = 2440587.5;
const JULIAN_DATE_J2000 = 2451549.5;
const MARS_SOL_DAYS_PER_EARTH_DAY = 1.0274912517;
const MARS_SOL_DATE_AT_J2000 = 44796;
const NASA_MARS24_EPOCH_CORRECTION = -0.0009626;
const TERRESTRIAL_TIME_OFFSET_SECONDS = 69.184;

function computeLocalSolarTime(epochMs: number, lonDeg: number): string {
  const jdUtc = epochMs / 86_400_000 + JULIAN_DATE_UNIX_EPOCH;
  const jdTt = jdUtc + TERRESTRIAL_TIME_OFFSET_SECONDS / 86_400;
  const msd =
    (jdTt - JULIAN_DATE_J2000) / MARS_SOL_DAYS_PER_EARTH_DAY +
    MARS_SOL_DATE_AT_J2000 +
    NASA_MARS24_EPOCH_CORRECTION;
  const mtcHours = (((msd % 1) + 1) % 1) * 24;
  const lstHours = (((mtcHours + lonDeg / 15) % 24) + 24) % 24;
  const h = Math.floor(lstHours);
  const m = Math.floor((lstHours - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} LST`;
}

function formatDms(value: number, positiveHemisphere: string, negativeHemisphere: string): string {
  const hemisphere = value >= 0 ? positiveHemisphere : negativeHemisphere;
  const totalSeconds = Math.round(Math.abs(value) * 3600);
  const degrees = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${degrees}°${String(minutes).padStart(2, '0')}'${String(seconds).padStart(2, '0')}"${hemisphere}`;
}

function formatMarsDms(latDeg: number, lonDeg: number): string {
  const normalizedLon = ((lonDeg + 180) % 360 + 360) % 360 - 180;
  return `${formatDms(latDeg, 'N', 'S')} ${formatDms(normalizedLon, 'E', 'W')}`;
}

function chooseScaleDistance(targetMeters: number): number {
  if (!Number.isFinite(targetMeters) || targetMeters <= 0) return 1000;
  const exponent = Math.floor(Math.log10(targetMeters));
  const power = 10 ** exponent;
  const candidates = [1, 2, 5].map((factor) => factor * power).filter((value) => value <= targetMeters);
  return candidates.at(-1) ?? power / 2;
}

function formatScaleDistance(meters: number): string {
  if (meters >= 1000) return `${Math.round(meters / 1000).toLocaleString()} km`;
  return `${Math.round(meters).toLocaleString()} m`;
}

function formatAltitude(meters: number): string {
  if (!Number.isFinite(meters)) return '—';
  if (meters < 10000) return `${Math.max(0, Math.round(meters)).toLocaleString()} m`;
  return `${(meters / 1000).toLocaleString(undefined, { maximumFractionDigits: 0 })} km`;
}

export function CursorTelemetryPill({
  telemetry,
  cameraTelemetry,
  renderProgress = null,
  verticalExaggeration,
  onChangeVerticalExaggeration,
  sunAzimuthDeg,
  onChangeSunAzimuthDeg,
  temperatureLs,
}: CursorTelemetryPillProps) {
  const [sunPopoverOpen, setSunPopoverOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const metersPerPixel = cameraTelemetry?.metersPerPixel ?? 0;
  const scaleDistance = chooseScaleDistance(metersPerPixel * 110);
  const scaleWidth = metersPerPixel > 0 ? Math.max(28, Math.min(124, scaleDistance / metersPerPixel)) : 72;

  const nextVe = (): VerticalExaggeration => {
    if (verticalExaggeration === 1) return 2;
    if (verticalExaggeration === 2) return 3;
    if (verticalExaggeration === 3) return 5;
    return 1;
  };

  return (
    <footer
      aria-label="Mars map scale, camera altitude, vertical exaggeration, sun angle, and areocentric coordinates"
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-30 flex h-8 sm:h-9 items-center justify-between gap-1.5 sm:gap-2 border-t border-white/15 bg-[#080c13]/70 px-2.5 text-[9px] text-slate-200 shadow-[0_-8px_24px_rgba(0,0,0,.25)] backdrop-blur-xl sm:px-4 sm:text-[10px]"
    >
      {/* Left: Scale Bar + Render Progress */}
      <div className="pointer-events-none flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2.5">
        <span className="hidden font-mono-tabular text-slate-400 lg:inline">AREOCENTRIC · AEROID</span>
        <div className="flex shrink-0 flex-col items-center gap-0.5" aria-label={`Map scale ${formatScaleDistance(scaleDistance)}`}>
          <span className="font-mono-tabular text-[8px] sm:text-[9px] leading-none text-slate-200">{formatScaleDistance(scaleDistance)}</span>
          <div className="relative h-1.5 border-t border-slate-200 max-w-[72px] sm:max-w-none" style={{ width: `${scaleWidth}px` }}>
            <span className="absolute left-0 top-[-2px] h-1.5 border-l border-slate-200" />
            <span className="absolute right-0 top-[-2px] h-1.5 border-r border-slate-200" />
          </div>
        </div>
        {renderProgress !== null && (
          <div
            className="ml-0.5 flex shrink-0 items-center gap-1 sm:gap-1.5"
            aria-label={`Terrain and imagery render progress ${renderProgress}%`}
          >
            <svg
              viewBox="0 0 16 16"
              className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${renderProgress < 100 ? 'animate-spin' : ''}`}
              aria-hidden="true"
            >
              <circle
                cx="8"
                cy="8"
                r="5.5"
                fill="none"
                stroke="#3b82f6"
                strokeWidth="2.4"
                strokeLinecap="butt"
                strokeDasharray={renderProgress < 100 ? '25.5 10' : undefined}
              />
            </svg>
            <span className="font-mono-tabular text-[9px] sm:text-[10px] leading-none text-slate-200 tabular-nums">
              {renderProgress}%
            </span>
          </div>
        )}
      </div>

      {/* Center: Camera Altitude + Vertical Exaggeration + Sun Azimuth + Ls */}
      <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-2 font-mono-tabular">
        <span className="text-slate-400">
          <span className="hidden sm:inline">Cam: </span>
          <span className="text-cyan-200">{formatAltitude(cameraTelemetry?.altitudeAboveEllipsoidMeters ?? NaN)}</span>
        </span>

        <button
          type="button"
          onClick={() => onChangeVerticalExaggeration(nextVe())}
          title="Toggle Vertical Exaggeration (1×, 2×, 3×, 5×). Telemetry & measurements stay 1× true."
          className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] cursor-pointer transition-colors ${
            verticalExaggeration !== 1
              ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
              : 'border-white/15 bg-white/[0.05] text-slate-300 hover:bg-white/15'
          }`}
        >
          <Mountain className="h-2.5 w-2.5" aria-hidden="true" />
          <span>VE {verticalExaggeration}×</span>
        </button>

        <button
          type="button"
          onClick={() => setSunPopoverOpen((v) => !v)}
          title="Adjust solar illumination azimuth angle to reveal crater and ridge shadows"
          className={`hidden sm:inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] cursor-pointer transition-colors ${
            sunAzimuthDeg !== null
              ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
              : 'border-white/15 bg-white/[0.05] text-slate-300 hover:bg-white/15'
          }`}
        >
          <Sun className="h-2.5 w-2.5" aria-hidden="true" />
          <span>{sunAzimuthDeg === null ? 'Sun Auto' : `Sun ${Math.round(sunAzimuthDeg)}°`}</span>
        </button>

        <span className="hidden lg:inline text-slate-400">Ls {temperatureLs}°</span>

        {sunPopoverOpen && (
          <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-50 w-56 rounded-2xl border border-white/20 bg-[#0B0F17]/95 p-3 shadow-2xl backdrop-blur-xl space-y-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="font-semibold text-amber-300">Solar Illumination Azimuth</span>
              <button
                type="button"
                onClick={() => {
                  onChangeSunAzimuthDeg(null);
                  setSunPopoverOpen(false);
                }}
                className="text-cyan-300 hover:underline cursor-pointer"
              >
                Auto
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={359}
              step={5}
              value={sunAzimuthDeg ?? 315}
              onChange={(e) => onChangeSunAzimuthDeg(Number(e.target.value))}
              aria-label="Solar illumination azimuth degrees"
              className="w-full cursor-pointer accent-amber-400"
            />
            <div className="flex justify-between text-[9px] text-slate-400">
              <span>0° N</span>
              <span>{sunAzimuthDeg === null ? 'Camera-relative' : `${Math.round(sunAzimuthDeg)}°`}</span>
              <span>270° W</span>
            </div>
          </div>
        )}
      </div>

      {/* Right: Areocentric Coords + Local Solar Time + Elevation */}
      <div className="pointer-events-none min-w-0 truncate text-right font-mono-tabular">
        {telemetry ? (
          <span className="whitespace-nowrap">
            <span className="text-slate-200">{formatMarsDms(telemetry.latDeg, telemetry.lonDeg)}</span>
            <span className="mx-1 text-slate-600 hidden md:inline">·</span>
            <span className="text-amber-200/90 hidden md:inline">
              {computeLocalSolarTime(nowMs, telemetry.lonDeg)}
            </span>
            <span className="mx-1 text-slate-600">·</span>
            <span className="text-cyan-300">{formatSurfaceElevation(telemetry.elevationMeters)}</span>
          </span>
        ) : (
          <span className="text-slate-400">
            <span className="hidden sm:inline">Move cursor over Mars for coords · Aeroid datum</span>
            <span className="sm:hidden">Tap globe · Aeroid</span>
          </span>
        )}
      </div>
    </footer>
  );
}
