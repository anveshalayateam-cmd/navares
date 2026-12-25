import { ChevronDown, ChevronUp, CloudSun, Grid3X3, MapPin, Pencil } from 'lucide-react';
import { useState } from 'react';
import { MARS_TEMPERATURE_GRADIENT_CSS } from '../utils/marsOverlayMaps';

export type MapStyleMode = 'optical' | 'temperature' | 'radiation' | 'elevation';

interface MapStyleBarProps {
  mapStyle: MapStyleMode;
  onChangeMapStyle: (style: MapStyleMode) => void;
  gridEnabled: boolean;
  onToggleGrid: () => void;
  dropPinMode: boolean;
  onToggleDropPin: () => void;
  weatherEnabled: boolean;
  onToggleWeather: () => void;
  siteAnalysisMode: boolean;
  onToggleSiteAnalysis: () => void;
  temperatureLs: number;
  onTemperatureLsChange: (ls: number) => void;
}

const STYLE_OPTIONS: Array<{ id: MapStyleMode; label: string; title: string }> = [
  { id: 'optical', label: 'Optical', title: 'NASA Viking 232m Color + MRO CTX/HiRISE Detail (open Workspace → Layers for raw grayscale)' },
  { id: 'radiation', label: 'Radiation', title: 'Modeled Surface Radiation (1D atmospheric column shielding calibrated to MSL RAD)' },
  { id: 'temperature', label: 'Temperature', title: 'NASA MGS TES daytime retrievals by Mars solar season (with multi-season fallback)' },
  { id: 'elevation', label: 'Elevation', title: 'MOLA / MDEM200M Grayscale Elevation (Black = Lowest, White = Highest)' },
];

function LegendCollapseHeader({
  label,
  collapsed,
  onToggle,
}: {
  label: string;
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-1">
      <span className="font-display text-[10px] uppercase tracking-[0.16em] text-slate-300">{label}</span>
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-label={collapsed ? `Expand ${label} billboard` : `Collapse ${label} billboard`}
        title={collapsed ? `Expand ${label} billboard` : `Collapse ${label} billboard`}
        onClick={onToggle}
        className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
      >
        {collapsed ? <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />}
      </button>
    </div>
  );
}

export function MapStyleBar({
  mapStyle,
  onChangeMapStyle,
  gridEnabled,
  onToggleGrid,
  dropPinMode,
  onToggleDropPin,
  weatherEnabled,
  onToggleWeather,
  siteAnalysisMode,
  onToggleSiteAnalysis,
  temperatureLs,
  onTemperatureLsChange,
}: MapStyleBarProps) {
  const [collapsedLegendMode, setCollapsedLegendMode] = useState<MapStyleMode | null>(null);

  const toggleLegend = (mode: MapStyleMode) => {
    setCollapsedLegendMode((current) => (current === mode ? null : mode));
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-10 md:bottom-14 z-20 flex flex-col items-center gap-1.5 sm:gap-2.5 px-2 sm:px-4">
      {mapStyle === 'temperature' && (
        <div className="pointer-events-auto flex w-[min(22rem,calc(100vw-6.25rem))] sm:w-[22rem] max-w-[calc(100vw-1rem)] max-h-[min(12.5rem,30dvh)] flex-col rounded-2xl border border-white/20 bg-[#0B0F17]/48 px-3 py-1.5 sm:px-4 sm:py-2 backdrop-blur-xl shadow-[0_16px_44px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.12)] overflow-hidden">
          <LegendCollapseHeader label="Temperature legend" collapsed={collapsedLegendMode === 'temperature'} onToggle={() => toggleLegend('temperature')} />
          {collapsedLegendMode !== 'temperature' && (
            <div className="hud-scroll mt-1.5 flex flex-col gap-1.5 overflow-y-auto pr-0.5">
              <div
                aria-label="Temperature scale from -125°C violet/blue to +20°C red"
                className="h-2.5 w-full rounded-full border border-white/15"
                style={{ background: MARS_TEMPERATURE_GRADIENT_CSS }}
              />
              <div className="relative h-4 w-full whitespace-nowrap font-mono-tabular text-[9px] text-slate-200 sm:text-[11px]">
                <span className="absolute left-0 text-indigo-300">-125°C</span>
                <span className="absolute text-cyan-300" style={{ left: '34.48%', transform: 'translateX(-50%)' }}>-75°C</span>
                <span className="absolute text-emerald-300" style={{ left: '65.52%', transform: 'translateX(-50%)' }}>-30°C</span>
                <span className="absolute text-orange-400" style={{ left: '86.21%', transform: 'translateX(-50%)' }}>0°C</span>
                <span className="absolute right-0 font-semibold text-red-400">+20°C</span>
              </div>
              <div className="mt-0.5 w-full border-t border-white/10 pt-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-300">
                  <label htmlFor="mars-tes-season" className="font-medium text-cyan-200">TES season · Ls {temperatureLs}°–{temperatureLs + 30}°</label>
                  <span className="text-[9px] text-slate-300/75">12 archive files</span>
                </div>
                <input
                  id="mars-tes-season"
                  type="range"
                  min={0}
                  max={330}
                  step={30}
                  value={temperatureLs}
                  onChange={(event) => onTemperatureLsChange(Number(event.target.value))}
                  aria-label="Mars solar longitude season for NASA TES surface temperatures"
                  className="mt-1 w-full cursor-pointer accent-cyan-400"
                />
                <p className="text-[9px] leading-snug text-slate-300/75">NASA MGS TES daytime retrievals; sparse Ls cells fall back to multi-season average; cells with zero archive hits remain transparent.</p>
              </div>
            </div>
          )}
        </div>
      )}

      {mapStyle === 'radiation' && (
        <div className="pointer-events-auto flex w-[min(24rem,calc(100vw-6.25rem))] md:w-auto md:max-w-[min(44rem,calc(100vw-11rem))] max-h-[min(10.5rem,26dvh)] flex-col rounded-2xl border border-[#00FF41]/35 bg-[#050C07]/48 px-3 py-1.5 sm:px-4 sm:py-2 backdrop-blur-xl shadow-[0_16px_44px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.1)] overflow-hidden">
          <LegendCollapseHeader label="Radiation legend" collapsed={collapsedLegendMode === 'radiation'} onToggle={() => toggleLegend('radiation')} />
          {collapsedLegendMode !== 'radiation' && (
            <div className="hud-scroll mt-1.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 overflow-y-auto pr-0.5">
              <span className="text-[10px] sm:text-[11px] font-medium text-slate-100">Modeled Dose (1D Elevation · MSL RAD):</span>
              <span className="whitespace-nowrap font-mono-tabular text-[10px] sm:text-[11px] text-slate-200">0.2 mSv/day (Sheltered)</span>
              <div aria-label="Radiation scale from 0.2 mSv/day sheltered black to 1.2+ mSv/day high exposure bright green" className="h-2.5 w-28 sm:w-44 rounded-full border border-white/15" style={{ background: 'linear-gradient(90deg, #000000 0%, #001a05 22%, #008f11 55%, #00ff41 85%, #7dff9b 100%)' }} />
              <span className="whitespace-nowrap font-mono-tabular text-[10px] sm:text-[11px] font-semibold text-[#00FF41]">1.2+ mSv/day (High)</span>
            </div>
          )}
        </div>
      )}

      {mapStyle === 'elevation' && (
        <div className="pointer-events-auto flex w-[min(24rem,calc(100vw-6.25rem))] md:w-auto md:max-w-[min(44rem,calc(100vw-11rem))] max-h-[min(10.5rem,26dvh)] flex-col rounded-2xl border border-white/20 bg-[#0B0F17]/48 px-3 py-1.5 sm:px-4 sm:py-2 backdrop-blur-xl shadow-[0_16px_44px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.12)] overflow-hidden">
          <LegendCollapseHeader label="Elevation legend" collapsed={collapsedLegendMode === 'elevation'} onToggle={() => toggleLegend('elevation')} />
          {collapsedLegendMode !== 'elevation' && (
            <div className="hud-scroll mt-1.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 overflow-y-auto pr-0.5">
              <span className="whitespace-nowrap font-mono-tabular text-[10px] sm:text-[11px] text-slate-200">-8 km (Lowest)</span>
              <div aria-label="Grayscale elevation scale from -8 km black to +21 km white" className="h-2.5 w-28 sm:w-44 rounded-full border border-white/20" style={{ background: 'linear-gradient(90deg, #000000 0%, #808080 50%, #ffffff 100%)' }} />
              <span className="whitespace-nowrap font-mono-tabular text-[10px] sm:text-[11px] text-slate-200">0 km (Mid)</span>
              <span className="text-slate-400" aria-hidden="true">·</span>
              <span className="whitespace-nowrap font-mono-tabular text-[10px] sm:text-[11px] font-semibold text-white">+21 km (Highest)</span>
            </div>
          )}
        </div>
      )}

      {/* Compact wrapped utility row on <md, symmetric 3-column grid on md+ */}
      <div className="relative flex w-full max-w-[calc(100vw-0.5rem)] flex-col items-center gap-1.5 md:grid md:max-w-none md:min-h-10 md:grid-cols-[1fr_auto_1fr] md:gap-x-3 md:gap-y-0">
        {/* Desktop left group (hidden as separate group on <md, rendered inside compact action row below on <md) */}
        <div className="pointer-events-auto hidden md:flex items-center gap-2 md:justify-self-end">
          <button
            type="button"
            aria-pressed={dropPinMode}
            aria-label={dropPinMode ? 'Drop a Pin: ON' : 'Drop a Pin'}
            onClick={onToggleDropPin}
            className={`group inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-full border px-3 text-xs font-medium whitespace-nowrap shadow-2xl backdrop-blur-md transition-all duration-200 hover:px-3.5 focus-visible:px-3.5 ${
              dropPinMode
                ? 'border-sky-300/50 bg-sky-500/20 text-sky-100 px-3.5'
                : 'border-white/15 bg-[#0B0F17]/50 text-slate-200 hover:bg-[#0B0F17]/70 hover:text-white'
            }`}
            title="Drop a temporary named pin on Mars for this session"
          >
            <MapPin className={`h-4 w-4 shrink-0 ${dropPinMode ? 'text-sky-300' : 'text-slate-400'}`} aria-hidden="true" />
            <span
              className={`overflow-hidden transition-all duration-200 ${
                dropPinMode
                  ? 'ml-2 max-w-[7rem] opacity-100'
                  : 'max-w-0 opacity-0 group-hover:ml-2 group-hover:max-w-[7rem] group-hover:opacity-100 group-focus-visible:ml-2 group-focus-visible:max-w-[7rem] group-focus-visible:opacity-100'
              }`}
            >
              Drop a Pin
            </span>
          </button>

          <button
            type="button"
            aria-pressed={gridEnabled}
            aria-label={`Grid (Lat/Lon): ${gridEnabled ? 'ON' : 'OFF'}`}
            onClick={onToggleGrid}
            className={`group inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-full border px-3 text-xs font-medium whitespace-nowrap shadow-2xl backdrop-blur-md transition-all duration-200 hover:px-3.5 focus-visible:px-3.5 ${
              gridEnabled
                ? 'border-cyan-300/45 bg-cyan-400/15 text-cyan-100'
                : 'border-white/15 bg-[#0B0F17]/50 text-slate-200 hover:bg-[#0B0F17]/70 hover:text-white'
            }`}
            title="Show or hide 15° latitude and longitude graticule lines"
          >
            <Grid3X3 className={`h-4 w-4 shrink-0 ${gridEnabled ? 'text-cyan-300' : 'text-slate-400'}`} aria-hidden="true" />
            <span className="max-w-0 overflow-hidden opacity-0 transition-all duration-200 group-hover:ml-2 group-hover:max-w-[11rem] group-hover:opacity-100 group-focus-visible:ml-2 group-focus-visible:max-w-[11rem] group-focus-visible:opacity-100">
              Grid (Lat/Lon): {gridEnabled ? 'ON' : 'OFF'}
            </span>
          </button>
        </div>

        <div className="pointer-events-auto max-w-[calc(100vw-1rem)] md:justify-self-center">
          <div role="radiogroup" aria-label="Mars base imagery layer" className="hud-scroll flex max-w-full items-center gap-0.5 sm:gap-1 overflow-x-auto rounded-full border border-white/20 bg-[#0B0F17]/50 p-1 shadow-[0_16px_44px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.1)] backdrop-blur-xl">
            {STYLE_OPTIONS.map((opt) => {
              const active = mapStyle === opt.id;
              const isRadiationActive = active && opt.id === 'radiation';
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  title={opt.title}
                  onClick={() => onChangeMapStyle(opt.id)}
                  className={`shrink-0 cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors duration-150 sm:px-3.5 sm:py-1.5 sm:text-xs ${
                    isRadiationActive
                      ? 'bg-[#00FF41] font-semibold text-black shadow-sm'
                      : active
                        ? 'bg-white font-semibold text-slate-950 shadow-sm'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Desktop right group */}
        <div className="pointer-events-auto hidden md:flex items-center gap-2 md:justify-self-start">
          <button
            type="button"
            aria-pressed={weatherEnabled}
            aria-label={`Weather: ${weatherEnabled ? 'ON' : 'OFF'}`}
            onClick={onToggleWeather}
            className={`group inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-full border px-3 text-xs font-medium whitespace-nowrap shadow-2xl backdrop-blur-md transition-all duration-200 hover:px-3.5 focus-visible:px-3.5 ${
              weatherEnabled
                ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                : 'border-white/15 bg-[#0B0F17]/50 text-slate-200 hover:bg-[#0B0F17]/70 hover:text-white'
            }`}
            title="Show or hide NASA TES daytime temperature samples on existing map labels"
          >
            <CloudSun className={`h-4 w-4 shrink-0 ${weatherEnabled ? 'text-cyan-300' : 'text-slate-400'}`} aria-hidden="true" />
            <span className="max-w-0 overflow-hidden opacity-0 transition-all duration-200 group-hover:ml-2 group-hover:max-w-[9rem] group-hover:opacity-100 group-focus-visible:ml-2 group-focus-visible:max-w-[9rem] group-focus-visible:opacity-100">
              Weather: {weatherEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={siteAnalysisMode}
            aria-label={siteAnalysisMode ? 'Pencil: ON' : 'Pencil'}
            onClick={onToggleSiteAnalysis}
            className={`group inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-full border px-3 text-xs font-medium whitespace-nowrap shadow-2xl backdrop-blur-md transition-all duration-200 hover:px-3.5 focus-visible:px-3.5 ${
              siteAnalysisMode
                ? 'border-amber-300/50 bg-amber-500/20 text-amber-100 px-3.5'
                : 'border-white/15 bg-[#0B0F17]/50 text-slate-200 hover:bg-[#0B0F17]/70 hover:text-white'
            }`}
            title="Draw any shape on Mars with Pencil to analyse Radiation, Temperature, Elevation, Water & Habitability"
          >
            <Pencil className={`h-4 w-4 shrink-0 ${siteAnalysisMode ? 'text-amber-300' : 'text-slate-400'}`} aria-hidden="true" />
            <span
              className={`overflow-hidden transition-all duration-200 ${
                siteAnalysisMode
                  ? 'ml-2 max-w-[6rem] opacity-100'
                  : 'max-w-0 opacity-0 group-hover:ml-2 group-hover:max-w-[6rem] group-hover:opacity-100 group-focus-visible:ml-2 group-focus-visible:max-w-[6rem] group-focus-visible:opacity-100'
              }`}
            >
              Pencil
            </span>
          </button>
        </div>

        {/* Compact single-row quick tools on <md */}
        <div className="pointer-events-auto flex max-w-[calc(100vw-1rem)] items-center justify-center gap-1.5 overflow-x-auto hud-scroll md:hidden">
          <button
            type="button"
            aria-pressed={dropPinMode}
            aria-label={dropPinMode ? 'Drop a Pin: ON' : 'Drop a Pin'}
            onClick={onToggleDropPin}
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium whitespace-nowrap shadow-xl backdrop-blur-md transition-colors ${
              dropPinMode
                ? 'border-sky-300/50 bg-sky-500/20 text-sky-100'
                : 'border-white/15 bg-[#0B0F17]/50 text-slate-200 hover:bg-[#0B0F17]/70 hover:text-white'
            }`}
            title="Drop a temporary named pin on Mars for this session"
          >
            <MapPin className={`h-3.5 w-3.5 shrink-0 ${dropPinMode ? 'text-sky-300' : 'text-slate-400'}`} aria-hidden="true" />
            <span>Pin</span>
          </button>

          <button
            type="button"
            aria-pressed={gridEnabled}
            aria-label={`Grid (Lat/Lon): ${gridEnabled ? 'ON' : 'OFF'}`}
            onClick={onToggleGrid}
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium whitespace-nowrap shadow-xl backdrop-blur-md transition-colors ${
              gridEnabled
                ? 'border-cyan-300/45 bg-cyan-400/15 text-cyan-100'
                : 'border-white/15 bg-[#0B0F17]/50 text-slate-200 hover:bg-[#0B0F17]/70 hover:text-white'
            }`}
            title="Show or hide 15° latitude and longitude graticule lines"
          >
            <Grid3X3 className={`h-3.5 w-3.5 shrink-0 ${gridEnabled ? 'text-cyan-300' : 'text-slate-400'}`} aria-hidden="true" />
            <span>Grid</span>
          </button>

          <button
            type="button"
            aria-pressed={weatherEnabled}
            aria-label={`Weather: ${weatherEnabled ? 'ON' : 'OFF'}`}
            onClick={onToggleWeather}
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium whitespace-nowrap shadow-xl backdrop-blur-md transition-colors ${
              weatherEnabled
                ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                : 'border-white/15 bg-[#0B0F17]/50 text-slate-200 hover:bg-[#0B0F17]/70 hover:text-white'
            }`}
            title="Show or hide NASA TES daytime temperature samples on existing map labels"
          >
            <CloudSun className={`h-3.5 w-3.5 shrink-0 ${weatherEnabled ? 'text-cyan-300' : 'text-slate-400'}`} aria-hidden="true" />
            <span>Weather</span>
          </button>

          <button
            type="button"
            aria-pressed={siteAnalysisMode}
            aria-label={siteAnalysisMode ? 'Pencil: ON' : 'Pencil'}
            onClick={onToggleSiteAnalysis}
            className={`inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium whitespace-nowrap shadow-xl backdrop-blur-md transition-colors ${
              siteAnalysisMode
                ? 'border-amber-300/50 bg-amber-500/20 text-amber-100'
                : 'border-white/15 bg-[#0B0F17]/50 text-slate-200 hover:bg-[#0B0F17]/70 hover:text-white'
            }`}
            title="Draw any shape on Mars with Pencil to analyse Radiation, Temperature, Elevation, Water & Habitability"
          >
            <Pencil className={`h-3.5 w-3.5 shrink-0 ${siteAnalysisMode ? 'text-amber-300' : 'text-slate-400'}`} aria-hidden="true" />
            <span>Pencil</span>
          </button>
        </div>
      </div>
    </div>
  );
}
