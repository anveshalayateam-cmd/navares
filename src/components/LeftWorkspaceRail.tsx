import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Eye,
  FileUp,
  Layers,
  MapPin,
  Mountain,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Ruler,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ChangeEvent, useRef, useState } from 'react';
import { MARS_TARGETS, MarsTarget } from '../data/marsData';
import {
  GUIDED_TOURS,
  GuidedTour,
  SCALE_ANCHORS,
} from '../globe/marsGuidesAndAnchors';
import {
  BaseImageryId,
  CompareLayerMode,
  CustomGeoJsonOverlay,
  OpticalColorMode,
  ScaleAnchorId,
  VerticalExaggeration,
  WorkspaceMode,
  WorkspaceOverlays,
} from '../globe/marsLayerTypes';

type RailTab = 'tours' | 'layers' | 'tools';

interface LeftWorkspaceRailProps {
  open: boolean;
  onToggleOpen: () => void;
  mode: WorkspaceMode;
  onChangeMode: (mode: WorkspaceMode) => void;
  baseImagery: BaseImageryId;
  onChangeBaseImagery: (base: BaseImageryId) => void;
  colorMode: OpticalColorMode;
  onChangeColorMode: (cm: OpticalColorMode) => void;
  verticalExaggeration: VerticalExaggeration;
  onChangeVerticalExaggeration: (ve: VerticalExaggeration) => void;
  overlays: WorkspaceOverlays;
  onChangeOverlays: (next: WorkspaceOverlays) => void;
  temperatureLs: number;
  onChangeTemperatureLs: (ls: number) => void;
  weatherEnabled: boolean;
  onToggleWeather: () => void;
  gridEnabled: boolean;
  onToggleGrid: () => void;
  showSatellites: boolean;
  onToggleSatellites: () => void;
  showRovers: boolean;
  onToggleRovers: () => void;
  compareMode: CompareLayerMode;
  onChangeCompareMode: (cmp: CompareLayerMode) => void;
  customPins: MarsTarget[];
  onSelectTarget: (target: MarsTarget) => void;
  onDeleteCustomPin: (pinId: string) => void;
  activeTour: GuidedTour | null;
  activeTourStopIdx: number;
  onStartTour: (tour: GuidedTour) => void;
  onStepTour: (delta: -1 | 1) => void;
  onExitTour: () => void;
  customGeoJson: CustomGeoJsonOverlay | null;
  onUploadGeoJson: (rawText: string, filename: string) => string | null;
  onClearGeoJson: () => void;
  onCopyShareLink: () => void;
  onExportGeoJson: () => void;
  onActivateMeasure: () => void;
  onActivateSiteAnalysis: () => void;
  onActivateRoute: () => void;
  onActivateDropPin: () => void;
}

const COMPARE_OPTIONS: Array<{ id: CompareLayerMode; label: string }> = [
  { id: 'none', label: 'Off' },
  { id: 'ctx-grayscale', label: 'CTX Grayscale (5m)' },
  { id: 'mola-relief', label: 'MOLA/HRSC Hillshade' },
  { id: 'elevation', label: 'Elevation Ramp' },
  { id: 'temperature', label: 'TES Temp (Ls)' },
  { id: 'radiation', label: 'Radiation (Model)' },
  { id: 'water', label: 'Odyssey H₂O' },
];

export function LeftWorkspaceRail({
  open,
  onToggleOpen,
  mode,
  onChangeMode,
  baseImagery,
  onChangeBaseImagery,
  colorMode,
  onChangeColorMode,
  verticalExaggeration,
  onChangeVerticalExaggeration,
  overlays,
  onChangeOverlays,
  temperatureLs,
  onChangeTemperatureLs,
  weatherEnabled,
  onToggleWeather,
  gridEnabled,
  onToggleGrid,
  showSatellites,
  onToggleSatellites,
  showRovers,
  onToggleRovers,
  compareMode,
  onChangeCompareMode,
  customPins,
  onSelectTarget,
  onDeleteCustomPin,
  activeTour,
  activeTourStopIdx,
  onStartTour,
  onStepTour,
  onExitTour,
  customGeoJson,
  onUploadGeoJson,
  onClearGeoJson,
  onCopyShareLink,
  onExportGeoJson,
  onActivateMeasure,
  onActivateSiteAnalysis,
  onActivateRoute,
  onActivateDropPin,
}: LeftWorkspaceRailProps) {
  const [activeTab, setActiveTab] = useState<RailTab>(mode === 'gis' ? 'layers' : 'tours');
  const [geoJsonError, setGeoJsonError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const err = onUploadGeoJson(text, file.name);
      setGeoJsonError(err);
    } catch (err) {
      setGeoJsonError(err instanceof Error ? err.message : 'Unable to read GeoJSON file.');
    }
  };

  const handleCopyLink = () => {
    onCopyShareLink();
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const toggleOverlay = (
    key: 'elevation' | 'temperature' | 'radiation' | 'water' | 'clouds'
  ) => {
    onChangeOverlays({
      ...overlays,
      [key]: { ...overlays[key], visible: !overlays[key].visible },
    });
  };

  const setOverlayOpacity = (
    key: 'elevation' | 'temperature' | 'radiation' | 'water',
    opacity: number
  ) => {
    onChangeOverlays({
      ...overlays,
      [key]: { ...overlays[key], visible: true, opacity },
    });
  };

  const featuredLandmarks = MARS_TARGETS.filter(
    (t) =>
      t.id === 'olympus-mons' ||
      t.id === 'valles-marineris' ||
      t.id === 'hellas-planitia' ||
      t.id === 'gale-crater' ||
      t.id === 'korolev-crater'
  );

  const currentStop = activeTour ? activeTour.stops[activeTourStopIdx] : null;

  return (
    <>
      {/* Collapsible Rail Toggle Pill + Guided Tour Player */}
      <div className="pointer-events-none fixed top-[60px] left-2.5 sm:top-[68px] sm:left-4 z-25 flex flex-col items-start gap-2">
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleOpen}
            aria-expanded={open}
            aria-label={open ? 'Collapse workspace rail' : 'Open Projects, Layers & Tours rail'}
            title="Projects, Layers & Guided Tours"
            className={`inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium backdrop-blur-xl shadow-xl transition-colors cursor-pointer ${
              open
                ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                : 'border-white/20 bg-[#0B0F17]/55 text-slate-200 hover:bg-[#0B0F17]/80 hover:text-white'
            }`}
          >
            {open ? (
              <PanelLeftClose className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            ) : (
              <PanelLeftOpen className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
            )}
            <span>Workspace</span>
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            title="Copy shareable deep link (preserves camera, lighting, VE, and active layers)"
            className="inline-flex h-8 sm:h-9 items-center gap-1.5 rounded-full border border-white/20 bg-[#0B0F17]/55 px-2.5 text-xs font-medium text-slate-200 backdrop-blur-xl shadow-xl hover:bg-[#0B0F17]/80 hover:text-white cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            <span className="hidden sm:inline">{copiedLink ? 'Copied!' : 'Share'}</span>
          </button>
        </div>

        {/* Active Guided Fly-To Story Card */}
        {activeTour && currentStop && (
          <section
            aria-label={`Guided story: ${activeTour.title}`}
            className="pointer-events-auto w-[min(21.5rem,calc(100vw-1.25rem))] rounded-2xl border border-amber-400/40 bg-[#0B0F17]/82 p-3.5 text-slate-100 shadow-2xl backdrop-blur-xl space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                  <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{activeTour.title}</span>
                </div>
                <h3 className="mt-0.5 font-display text-sm font-bold text-white">
                  {currentStop.title}
                </h3>
                <p className="font-mono-tabular text-[10px] text-cyan-200/85">
                  {currentStop.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={onExitTour}
                aria-label="Exit guided story"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-slate-200">{currentStop.narrative}</p>

            <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
              <span className="font-mono-tabular text-[10px] text-slate-400">
                Stop {activeTourStopIdx + 1} / {activeTour.stops.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={activeTourStopIdx === 0}
                  onClick={() => onStepTour(-1)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] font-medium text-slate-200 disabled:opacity-40 hover:bg-white/15 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="h-3 w-3" aria-hidden="true" />
                  <span>Prev</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    activeTourStopIdx + 1 >= activeTour.stops.length
                      ? onExitTour()
                      : onStepTour(1)
                  }
                  className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-300 cursor-pointer"
                >
                  <span>
                    {activeTourStopIdx + 1 >= activeTour.stops.length ? 'Finish' : 'Next'}
                  </span>
                  <ChevronRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Collapsible Left Rail Drawer */}
        {open && (
          <aside
            aria-label="Projects, layers, and catalog rail"
            className="pointer-events-auto flex w-[min(21.5rem,calc(100vw-1.25rem))] max-h-[calc(100dvh-16rem)] flex-col overflow-hidden rounded-2xl border border-white/20 bg-[#0B0F17]/78 backdrop-blur-xl shadow-[0_24px_60px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.12)]"
          >
            {/* Mobile-only compact mode switcher inside rail */}
            <div className="grid grid-cols-4 gap-1 border-b border-white/10 p-1.5 md:hidden">
              {(
                [
                  { id: 'explore', label: 'Explore' },
                  { id: 'study', label: 'Lab' },
                  { id: 'gis', label: 'GIS' },
                  { id: 'ground', label: 'Ground' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeMode(m.id)}
                  className={`rounded-lg py-1 text-[11px] font-medium cursor-pointer ${
                    mode === m.id
                      ? 'bg-white text-slate-950 font-semibold'
                      : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Rail Section Tabs */}
            <div className="grid grid-cols-3 gap-1 border-b border-white/10 bg-white/[0.03] p-1.5 shrink-0">
              {(
                [
                  { id: 'tours', label: 'Stories & Pins', icon: Compass },
                  { id: 'layers', label: 'Layer Stack', icon: Layers },
                  { id: 'tools', label: 'Lab & GIS', icon: Ruler },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-orange-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Rail Body */}
            <div className="hud-scroll min-h-0 flex-1 overflow-y-auto p-3 space-y-4 text-xs">
              {activeTab === 'tours' && (
                <>
                  <section className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-amber-300">
                        Guided Fly-To Stories
                      </h3>
                      <span className="text-[10px] text-slate-400">4 tours</span>
                    </div>
                    <div className="space-y-1.5">
                      {GUIDED_TOURS.map((tour) => (
                        <button
                          key={tour.id}
                          type="button"
                          onClick={() => onStartTour(tour)}
                          className="w-full rounded-xl border border-white/12 bg-white/[0.04] p-2.5 text-left transition-colors hover:border-amber-400/50 hover:bg-white/[0.08] cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white">{tour.title}</span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 font-mono-tabular text-[10px] text-amber-300 shrink-0">
                              <Play className="h-2.5 w-2.5" aria-hidden="true" />
                              {tour.durationLabel}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] leading-snug text-slate-300">
                            {tour.summary}
                          </p>
                        </button>
                      ))}
                    </div>
                  </section>

                  <section className="space-y-2 border-t border-white/10 pt-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-sky-300">
                        Saved &amp; Session Pins ({customPins.length})
                      </h3>
                      <button
                        type="button"
                        onClick={onActivateDropPin}
                        className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-medium text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                      >
                        <MapPin className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>+ Pin</span>
                      </button>
                    </div>
                    {customPins.length === 0 ? (
                      <p className="text-[11px] text-slate-400">
                        No saved pins yet. Drop a pin anywhere on Mars — pins persist locally and export as GeoJSON.
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {customPins.map((pin) => (
                          <li
                            key={pin.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1.5"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectTarget(pin)}
                              className="min-w-0 flex-1 text-left hover:text-sky-200 cursor-pointer"
                            >
                              <div className="truncate font-medium text-slate-100">{pin.name}</div>
                              <div className="truncate font-mono-tabular text-[10px] text-slate-400">
                                {pin.epochOrSol} · {pin.elevationMeters.toFixed(0)} m
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteCustomPin(pin.id)}
                              aria-label={`Delete ${pin.name}`}
                              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className="space-y-1.5 border-t border-white/10 pt-3">
                    <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      Featured Landmarks
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {featuredLandmarks.map((lm) => (
                        <button
                          key={lm.id}
                          type="button"
                          onClick={() => onSelectTarget(lm)}
                          className="rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-1 text-[11px] text-slate-200 hover:border-amber-400/50 hover:text-white cursor-pointer"
                        >
                          {lm.shortName}
                        </button>
                      ))}
                    </div>
                  </section>
                </>
              )}

              {activeTab === 'layers' && (
                <>
                  {/* 1. Base Imagery */}
                  <section className="space-y-2">
                    <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      1. Base Imagery
                    </h3>
                    <div className="grid grid-cols-1 gap-1.5">
                      {(
                        [
                          {
                            id: 'viking-natural',
                            label: 'Viking MDIM 2.1 + CTX/HiRISE',
                            tag: colorMode === 'natural-enhanced' ? 'APPROX. COLOR' : 'GRAYSCALE ZOOM',
                          },
                          {
                            id: 'ctx-grayscale',
                            label: 'MRO CTX + HiRISE Monochrome',
                            tag: 'UNMODIFIED',
                          },
                          {
                            id: 'mola-relief',
                            label: 'MOLA + HRSC Shaded Relief (200 m)',
                            tag: 'OBSERVED',
                          },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangeBaseImagery(opt.id)}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left cursor-pointer transition-colors ${
                            baseImagery === opt.id
                              ? 'border-orange-400/60 bg-orange-500/15 text-white'
                              : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
                          }`}
                        >
                          <span className="font-medium">{opt.label}</span>
                          <span className="font-mono-tabular text-[9px] text-amber-300/90 shrink-0">
                            {opt.tag}
                          </span>
                        </button>
                      ))}
                    </div>

                    {baseImagery === 'viking-natural' && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1.5">
                        <span className="text-[11px] text-slate-300">Close-Range CTX/HiRISE</span>
                        <div className="flex rounded-full border border-white/15 bg-black/30 p-0.5 text-[10px]">
                          <button
                            type="button"
                            onClick={() => onChangeColorMode('natural-enhanced')}
                            className={`rounded-full px-2 py-0.5 cursor-pointer ${
                              colorMode === 'natural-enhanced'
                                ? 'bg-amber-400 text-slate-950 font-semibold'
                                : 'text-slate-300'
                            }`}
                          >
                            Colorized
                          </button>
                          <button
                            type="button"
                            onClick={() => onChangeColorMode('true-grayscale')}
                            className={`rounded-full px-2 py-0.5 cursor-pointer ${
                              colorMode === 'true-grayscale'
                                ? 'bg-white text-slate-950 font-semibold'
                                : 'text-slate-300'
                            }`}
                          >
                            Raw Grayscale
                          </button>
                        </div>
                      </div>
                    )}
                  </section>

                  {/* 2. Elevation & Vertical Exaggeration */}
                  <section className="space-y-2 border-t border-white/10 pt-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-slate-300">
                        2. Elevation &amp; Relief
                      </h3>
                      <span className="font-mono-tabular text-[10px] text-cyan-300">
                        VE {verticalExaggeration}×
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1.5">
                      <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
                        <Mountain className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                        Vertical Exaggeration
                      </span>
                      <div className="flex gap-1">
                        {([1, 2, 3, 5] as const).map((ve) => (
                          <button
                            key={ve}
                            type="button"
                            onClick={() => onChangeVerticalExaggeration(ve)}
                            className={`rounded-md px-2 py-0.5 font-mono-tabular text-[10px] cursor-pointer ${
                              verticalExaggeration === ve
                                ? 'bg-cyan-400 text-slate-950 font-bold'
                                : 'bg-white/[0.06] text-slate-300 hover:bg-white/15'
                            }`}
                          >
                            {ve}×
                          </button>
                        ))}
                      </div>
                    </div>

                    <LayerOpacityRow
                      label="MOLA Elevation Ramp"
                      tag="DEM"
                      visible={overlays.elevation.visible}
                      opacity={overlays.elevation.opacity}
                      onToggle={() => toggleOverlay('elevation')}
                      onOpacity={(op) => setOverlayOpacity('elevation', op)}
                    />
                  </section>

                  {/* 3. Science Overlays */}
                  <section className="space-y-2 border-t border-white/10 pt-3">
                    <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      3. Climate, Water &amp; Radiation
                    </h3>
                    <LayerOpacityRow
                      label="MGS TES Daytime Temp"
                      tag={`Ls ${temperatureLs}°`}
                      visible={overlays.temperature.visible}
                      opacity={overlays.temperature.opacity}
                      onToggle={() => toggleOverlay('temperature')}
                      onOpacity={(op) => setOverlayOpacity('temperature', op)}
                    />
                    {overlays.temperature.visible && (
                      <div className="rounded-xl border border-cyan-400/20 bg-cyan-500/[0.06] px-2.5 py-2 space-y-1">
                        <div className="flex justify-between text-[10px] text-cyan-200">
                          <span>Solar Longitude (Ls)</span>
                          <span className="font-mono-tabular">
                            {temperatureLs}°–{temperatureLs + 30}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={330}
                          step={30}
                          value={temperatureLs}
                          onChange={(e) => onChangeTemperatureLs(Number(e.target.value))}
                          className="w-full cursor-pointer accent-cyan-400"
                        />
                      </div>
                    )}
                    <LayerOpacityRow
                      label="Odyssey GRS/NS Hydration (wt%)"
                      tag="OBSERVED"
                      visible={overlays.water.visible}
                      opacity={overlays.water.opacity}
                      onToggle={() => toggleOverlay('water')}
                      onOpacity={(op) => setOverlayOpacity('water', op)}
                    />
                    <LayerOpacityRow
                      label="Surface Radiation Shielding"
                      tag="MODEL"
                      visible={overlays.radiation.visible}
                      opacity={overlays.radiation.opacity}
                      onToggle={() => toggleOverlay('radiation')}
                      onOpacity={(op) => setOverlayOpacity('radiation', op)}
                    />
                  </section>

                  {/* 4. Missions, Footprints & Models */}
                  <section className="space-y-1.5 border-t border-white/10 pt-3">
                    <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      4. Missions, Provenance &amp; Models
                    </h3>
                    <SimpleToggleRow
                      label="Rovers & Landers"
                      active={showRovers}
                      onToggle={onToggleRovers}
                    />
                    <SimpleToggleRow
                      label="Active Orbiters & Tracks"
                      active={showSatellites}
                      onToggle={onToggleSatellites}
                    />
                    <SimpleToggleRow
                      label="HiRISE 25 cm/px Footprints"
                      badge="PROVENANCE"
                      active={overlays.footprints}
                      onToggle={() =>
                        onChangeOverlays({ ...overlays, footprints: !overlays.footprints })
                      }
                    />
                    <SimpleToggleRow
                      label="15° Areocentric Graticule"
                      active={gridEnabled}
                      onToggle={onToggleGrid}
                    />
                    <SimpleToggleRow
                      label="TES Weather Sample Badges"
                      active={weatherEnabled}
                      onToggle={onToggleWeather}
                    />
                    <SimpleToggleRow
                      label="Limb Cloud Veil"
                      badge="SYNTHETIC"
                      active={overlays.clouds.visible}
                      onToggle={() => toggleOverlay('clouds')}
                    />
                    <SimpleToggleRow
                      label="Ancient Shoreline Contours"
                      badge="MODEL"
                      active={overlays.hypotheses}
                      onToggle={() =>
                        onChangeOverlays({ ...overlays, hypotheses: !overlays.hypotheses })
                      }
                    />
                  </section>
                </>
              )}

              {activeTab === 'tools' && (
                <>
                  <section className="space-y-2">
                    <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                      Measurement &amp; Lab Sandboxes
                    </h3>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={onActivateMeasure}
                        className="rounded-xl border border-cyan-400/35 bg-cyan-500/12 px-2.5 py-2 text-left text-[11px] font-medium text-cyan-100 hover:bg-cyan-500/22 cursor-pointer"
                      >
                        Measure &amp; Profile
                      </button>
                      <button
                        type="button"
                        onClick={onActivateSiteAnalysis}
                        className="rounded-xl border border-amber-400/35 bg-amber-500/12 px-2.5 py-2 text-left text-[11px] font-medium text-amber-100 hover:bg-amber-500/22 cursor-pointer"
                      >
                        Site Sandbox (Model)
                      </button>
                      <button
                        type="button"
                        onClick={onActivateRoute}
                        className="rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-2 text-left text-[11px] font-medium text-emerald-100 hover:bg-emerald-500/22 cursor-pointer"
                      >
                        Traverse Route (Model)
                      </button>
                      <button
                        type="button"
                        onClick={onActivateDropPin}
                        className="rounded-xl border border-sky-400/35 bg-sky-500/12 px-2.5 py-2 text-left text-[11px] font-medium text-sky-100 hover:bg-sky-500/22 cursor-pointer"
                      >
                        Drop Pin
                      </button>
                    </div>
                  </section>

                  {/* Earth Scale Anchors */}
                  <section className="space-y-2 border-t border-white/10 pt-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-pink-300">
                        True-Scale Earth Anchors
                      </h3>
                      {overlays.scaleAnchor && (
                        <button
                          type="button"
                          onClick={() => onChangeOverlays({ ...overlays, scaleAnchor: null })}
                          className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400">
                      Projects familiar regions at true physical scale onto Mars around your current selection or view center.
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {SCALE_ANCHORS.map((anc) => {
                        const active = overlays.scaleAnchor === anc.id;
                        return (
                          <button
                            key={anc.id}
                            type="button"
                            title={anc.subtitle}
                            onClick={() =>
                              onChangeOverlays({
                                ...overlays,
                                scaleAnchor: active ? null : (anc.id as ScaleAnchorId),
                              })
                            }
                            className={`rounded-full border px-2.5 py-1 text-[10px] font-medium cursor-pointer ${
                              active
                                ? 'border-pink-400/60 bg-pink-500/25 text-pink-100'
                                : 'border-white/15 bg-white/[0.04] text-slate-300 hover:bg-white/10'
                            }`}
                          >
                            {anc.name.replace(' (True Scale)', '')}
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  {/* Split-Screen Swipe Compare */}
                  <section className="space-y-2 border-t border-white/10 pt-3">
                    <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-slate-300">
                      Split-Screen Swipe Compare
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {COMPARE_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => onChangeCompareMode(opt.id)}
                          className={`rounded-full border px-2.5 py-1 text-[10px] font-medium cursor-pointer ${
                            compareMode === opt.id
                              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                              : 'border-white/15 bg-white/[0.04] text-slate-300 hover:bg-white/10'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* BYO GeoJSON & Reproducible Exports */}
                  <section className="space-y-2 border-t border-white/10 pt-3">
                    <h3 className="font-display text-[11px] font-bold uppercase tracking-wider text-purple-300">
                      BYO GeoJSON &amp; Reproducible Export
                    </h3>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,.geojson,application/geo+json,application/json"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-purple-400/40 bg-purple-500/15 px-3 py-1.5 text-[11px] font-medium text-purple-100 hover:bg-purple-500/25 cursor-pointer"
                      >
                        <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Import GeoJSON</span>
                      </button>
                      <button
                        type="button"
                        onClick={onExportGeoJson}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[11px] font-medium text-slate-100 hover:bg-white/15 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Export GeoJSON</span>
                      </button>
                    </div>
                    {customGeoJson && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-purple-400/30 bg-purple-500/10 px-2.5 py-1.5 text-[11px]">
                        <span className="truncate text-purple-100">
                          {customGeoJson.name} ({customGeoJson.featureCount} features)
                        </span>
                        <button
                          type="button"
                          onClick={onClearGeoJson}
                          className="text-rose-300 hover:text-rose-200 cursor-pointer shrink-0"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                    {geoJsonError && (
                      <p className="text-[11px] text-rose-300">{geoJsonError}</p>
                    )}
                  </section>
                </>
              )}
            </div>
          </aside>
        )}
      </div>
    </>
  );
}

function LayerOpacityRow({
  label,
  tag,
  visible,
  opacity,
  onToggle,
  onOpacity,
}: {
  label: string;
  tag: string;
  visible: boolean;
  opacity: number;
  onToggle: () => void;
  onOpacity: (opacity: number) => void;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer"
        >
          <Eye
            className={`h-3.5 w-3.5 shrink-0 ${visible ? 'text-cyan-300' : 'text-slate-500'}`}
            aria-hidden="true"
          />
          <span className={`truncate text-[11px] font-medium ${visible ? 'text-white' : 'text-slate-300'}`}>
            {label}
          </span>
        </button>
        <span className="font-mono-tabular text-[9px] text-slate-400 shrink-0">{tag}</span>
      </div>
      {visible && (
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-400">Opacity</span>
          <input
            type="range"
            min={0.15}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => onOpacity(Number(e.target.value))}
            className="flex-1 cursor-pointer accent-cyan-400"
          />
          <span className="w-7 text-right font-mono-tabular text-[10px] text-slate-300">
            {Math.round(opacity * 100)}%
          </span>
        </div>
      )}
    </div>
  );
}

function SimpleToggleRow({
  label,
  badge,
  active,
  onToggle,
}: {
  label: string;
  badge?: string;
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] cursor-pointer transition-colors ${
        active
          ? 'border-cyan-400/45 bg-cyan-500/12 text-white'
          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
      }`}
    >
      <span className="truncate font-medium">{label}</span>
      <span className="flex items-center gap-1.5 shrink-0">
        {badge && (
          <span className="font-mono-tabular text-[9px] text-amber-300/90">{badge}</span>
        )}
        <span
          className={`h-2 w-2 rounded-full ${active ? 'bg-cyan-300' : 'bg-slate-600'}`}
          aria-hidden="true"
        />
      </span>
    </button>
  );
}
