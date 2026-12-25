import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CameraTelemetry, CursorTelemetry, CursorTelemetryPill } from './components/CursorTelemetryPill';
import { DropPinOverlay, DroppedPinCandidate } from './components/DropPinOverlay';
import { GroundViewModal } from './components/GroundViewModal';
import { InfoMenu } from './components/InfoMenu';
import { LandingPortal } from './components/LandingPortal';
import { LeftMarginControls } from './components/LeftMarginControls';
import { LeftWorkspaceRail } from './components/LeftWorkspaceRail';
import { MapStyleBar, MapStyleMode } from './components/MapStyleBar';
import {
  LiveSatellitePosition,
  MarsGlobe,
  MarsGlobeHandle,
} from './components/MarsGlobe';
import {
  LiveMeasurePreview,
  MeasureResult,
  MeasureToolOverlay,
} from './components/MeasureToolOverlay';
import { NavControls } from './components/NavControls';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SearchBar } from './components/SearchBar';
import { LiveSiteDrawPreview, SiteAnalysisOverlay } from './components/SiteAnalysisOverlay';
import { SplitCompareOverlay } from './components/SplitCompareOverlay';
import { SurvivalRouteOverlay } from './components/SurvivalRouteOverlay';
import { TargetInfoCard } from './components/TargetInfoCard';
import { WorkspaceModeBar } from './components/WorkspaceModeBar';
import { MARS_TARGETS, MarsTarget, TelemetryMode } from './data/marsData';
import { GuidedTour } from './globe/marsGuidesAndAnchors';
import {
  BaseImageryId,
  CompareLayerMode,
  CustomGeoJsonOverlay,
  DEFAULT_OVERLAYS,
  OpticalColorMode,
  VerticalExaggeration,
  WorkspaceMode,
  WorkspaceOverlays,
  getActiveProvenanceBadges,
} from './globe/marsLayerTypes';
import {
  LiveOrbiterElements,
  loadCachedOrbiterElements,
  refreshOrbiterEphemerides,
} from './services/marsOrbiterSync';
import {
  RoverTelemetryFix,
  loadCachedRoverTelemetry,
  refreshLiveRoverTelemetry,
} from './services/marsRoverTelemetry';
import {
  FALLBACK_WEATHER_STATIONS,
  MarsWeatherStation,
  fetchMarsWeatherTelemetry,
} from './services/marsWeather';
import {
  decodeWorkspaceFromHash,
  encodeWorkspaceToHash,
} from './state/workspaceUrl';
import {
  buildMarsWorkspaceGeoJson,
  parseUploadedGeoJson,
  triggerTextDownload,
} from './utils/geoExport';
import { formatLatLon, formatSurfaceElevation } from './utils/marsMath';
import {
  computeSurfaceRadiationDoseFromElev,
  formatMarsSurfaceTempC,
  getMarsSurfaceTempC,
} from './utils/marsOverlayMaps';
import { RouteEndpoint, SurvivalRouteResult } from './utils/marsPathfinder';
import {
  SitePolygonVertex,
  analyzeMarsSitePolygon,
  sampleMarsWaterAvailability,
} from './utils/marsWaterModel';

declare global {
  interface Window {
    __ARES_MAIN_ONLY__?: boolean;
  }
}

const CUSTOM_PINS_STORAGE_KEY = 'ilovemars_custom_pins_v1';

function loadPersistedCustomPins(): MarsTarget[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_PINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MarsTarget[]) : [];
  } catch {
    return [];
  }
}

function shouldBootDirectlyToMainSite(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.__ARES_MAIN_ONLY__ === true) return true;
  if (window.location.hash && window.location.hash.length > 2) return true;
  if (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  ) {
    return true;
  }
  try {
    return new URLSearchParams(window.location.search).get('main') === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const initialHashState = useMemo(
    () => (typeof window !== 'undefined' ? decodeWorkspaceFromHash(window.location.hash) : null),
    []
  );

  const [hasLaunched, setHasLaunched] = useState<boolean>(shouldBootDirectlyToMainSite);
  const globeRef = useRef<MarsGlobeHandle | null>(null);
  const [globeReady, setGlobeReady] = useState(false);

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(
    () => initialHashState?.mode ?? 'explore'
  );
  const [railOpen, setRailOpen] = useState<boolean>(false);
  const [baseImagery, setBaseImagery] = useState<BaseImageryId>(
    () => initialHashState?.baseImagery ?? 'viking-natural'
  );
  const [colorMode, setColorMode] = useState<OpticalColorMode>(
    () => initialHashState?.colorMode ?? 'natural-enhanced'
  );
  const [overlays, setOverlays] = useState<WorkspaceOverlays>(
    () => initialHashState?.overlays ?? DEFAULT_OVERLAYS
  );
  const [verticalExaggeration, setVerticalExaggeration] = useState<VerticalExaggeration>(
    () => initialHashState?.verticalExaggeration ?? 1
  );
  const [sunAzimuthDeg, setSunAzimuthDeg] = useState<number | null>(
    () => initialHashState?.sunAzimuthDeg ?? null
  );
  const [compareMode, setCompareMode] = useState<CompareLayerMode>(
    () => initialHashState?.compareMode ?? 'none'
  );
  const [compareSplit, setCompareSplit] = useState<number>(
    () => initialHashState?.compareSplit ?? 0.5
  );
  const [customGeoJson, setCustomGeoJson] = useState<CustomGeoJsonOverlay | null>(null);

  const [activeTour, setActiveTour] = useState<GuidedTour | null>(null);
  const [activeTourStopIdx, setActiveTourStopIdx] = useState<number>(0);

  const [selectedTarget, setSelectedTarget] = useState<MarsTarget | null>(null);
  const [temperatureLs, setTemperatureLs] = useState<number>(
    () => initialHashState?.temperatureLs ?? 0
  );
  const [telemetryMode, setTelemetryMode] = useState<TelemetryMode>('realtime');
  const [headingRad, setHeadingRad] = useState<number>(0);
  const [cameraTelemetry, setCameraTelemetry] = useState<CameraTelemetry | null>(null);
  const [renderProgress, setRenderProgress] = useState<number | null>(null);
  const [sunShadowEnabled, setSunShadowEnabled] = useState<boolean>(
    () => initialHashState?.sunShadowEnabled ?? true
  );
  const [gridEnabled, setGridEnabled] = useState<boolean>(
    () => initialHashState?.gridEnabled ?? false
  );
  const [showSatellites, setShowSatellites] = useState<boolean>(
    () => initialHashState?.showSatellites ?? false
  );
  const [showRovers, setShowRovers] = useState<boolean>(
    () => initialHashState?.showRovers ?? false
  );

  const [weatherEnabled, setWeatherEnabled] = useState<boolean>(
    () => initialHashState?.weatherEnabled ?? false
  );
  const [weatherStations, setWeatherStations] = useState<MarsWeatherStation[]>(
    FALLBACK_WEATHER_STATIONS
  );
  const weatherFetchedRef = useRef<boolean>(false);

  const [liveRovers, setLiveRovers] = useState<Record<string, RoverTelemetryFix>>(() =>
    loadCachedRoverTelemetry()
  );
  const [liveOrbiterElements, setLiveOrbiterElements] = useState<
    Record<string, LiveOrbiterElements>
  >(() => loadCachedOrbiterElements());
  const [liveSatellites, setLiveSatellites] = useState<Record<string, LiveSatellitePosition>>({});

  // Real-time cursor surface coordinates & MOLA/MDEM elevation
  const [cursorTelemetry, setCursorTelemetry] = useState<CursorTelemetry | null>(null);

  // Two-point geodesic distance & elevation profile measurement tool
  const [measureMode, setMeasureMode] = useState<boolean>(false);
  const [measureHasPointA, setMeasureHasPointA] = useState<boolean>(false);
  const [measureLivePreview, setMeasureLivePreview] = useState<LiveMeasurePreview | null>(null);
  const [measureResult, setMeasureResult] = useState<MeasureResult | null>(null);

  // Multi-objective Optimal Astronaut Survival Route Pathfinder (Study Lab Sandbox)
  const [routeMode, setRouteMode] = useState<boolean>(false);
  const [routeStart, setRouteStart] = useState<RouteEndpoint | null>(null);
  const [routeResult, setRouteResult] = useState<SurvivalRouteResult | null>(null);

  // Drop Pin state (persisted locally)
  const [dropPinMode, setDropPinMode] = useState<boolean>(false);
  const [pendingDropPoint, setPendingDropPoint] = useState<DroppedPinCandidate | null>(null);
  const [customPins, setCustomPins] = useState<MarsTarget[]>(loadPersistedCustomPins);

  // Pencil Freehand Site Habitability Analysis state (Study Lab Sandbox)
  const [siteAnalysisMode, setSiteAnalysisMode] = useState<boolean>(false);
  const [siteIsDrawing, setSiteIsDrawing] = useState<boolean>(false);
  const [siteLivePreview, setSiteLivePreview] = useState<LiveSiteDrawPreview | null>(null);
  const [sitePolygon, setSitePolygon] = useState<SitePolygonVertex[] | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOM_PINS_STORAGE_KEY, JSON.stringify(customPins));
    } catch {
      // Ignore storage quota errors
    }
  }, [customPins]);

  // Derive legacy single-select style indicator for MapStyleBar compatibility
  const mapStyle: MapStyleMode = useMemo(() => {
    if (overlays.temperature.visible) return 'temperature';
    if (overlays.radiation.visible) return 'radiation';
    if (overlays.elevation.visible) return 'elevation';
    return 'optical';
  }, [overlays.temperature.visible, overlays.radiation.visible, overlays.elevation.visible]);

  const handleChangeMapStyle = useCallback((nextStyle: MapStyleMode) => {
    setOverlays((prev) => ({
      ...prev,
      temperature: { ...prev.temperature, visible: nextStyle === 'temperature' },
      radiation: { ...prev.radiation, visible: nextStyle === 'radiation' },
      elevation: { ...prev.elevation, visible: nextStyle === 'elevation' },
      water: { ...prev.water, visible: false },
    }));
    if (nextStyle === 'optical') {
      setBaseImagery('viking-natural');
    }
  }, []);

  const provenanceBadges = useMemo(
    () => getActiveProvenanceBadges(baseImagery, colorMode, overlays, verticalExaggeration),
    [baseImagery, colorMode, overlays, verticalExaggeration]
  );

  const siteAnalysisResult = useMemo(
    () =>
      sitePolygon && sitePolygon.length >= 3
        ? analyzeMarsSitePolygon(sitePolygon, temperatureLs)
        : null,
    [sitePolygon, temperatureLs]
  );

  // Fetch NASA MSL REMS surface weather when Weather overlay is toggled ON
  useEffect(() => {
    if (!weatherEnabled || weatherFetchedRef.current) return;
    weatherFetchedRef.current = true;
    fetchMarsWeatherTelemetry().then((stations) => {
      setWeatherStations(stations);
    });
  }, [weatherEnabled]);

  // Synchronize live rover waypoints & JPL Horizons orbiter ephemeris with localStorage fallback
  useEffect(() => {
    let cancelled = false;

    const syncTelemetry = () => {
      refreshLiveRoverTelemetry(loadCachedRoverTelemetry()).then((updated) => {
        if (!cancelled) setLiveRovers(updated);
      });
      refreshOrbiterEphemerides(loadCachedOrbiterElements()).then((updated) => {
        if (!cancelled) setLiveOrbiterElements(updated);
      });
    };

    syncTelemetry();

    const handleOnline = () => syncTelemetry();
    const handleOffline = () => {
      setLiveRovers((prev) => {
        const next: Record<string, RoverTelemetryFix> = {};
        for (const [id, fix] of Object.entries(prev)) {
          next[id] = { ...fix, status: 'offline-fallback' };
        }
        return next;
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    const intervalId = window.setInterval(syncTelemetry, 300_000);

    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.clearInterval(intervalId);
    };
  }, []);

  const handleChangeWorkspaceMode = useCallback((nextMode: WorkspaceMode) => {
    setWorkspaceMode(nextMode);
    if (nextMode === 'gis') {
      setRailOpen(true);
      setOverlays((prev) => ({ ...prev, footprints: true }));
    } else if (nextMode === 'study') {
      setRailOpen(true);
      setShowRovers(true);
    } else if (nextMode === 'explore') {
      setRailOpen(false);
    } else if (nextMode === 'ground') {
      setShowRovers(true);
    }
  }, []);

  const handleStartTour = useCallback((tour: GuidedTour) => {
    setActiveTour(tour);
    setActiveTourStopIdx(0);
    setRailOpen(false);
    setWorkspaceMode('explore');
    const stop = tour.stops[0];
    if (stop) {
      globeRef.current?.flyToPose({
        latDeg: stop.latDeg,
        lonDeg: stop.lonDeg,
        altMeters: stop.altMeters,
        headingDeg: stop.headingDeg,
        tiltDeg: stop.tiltDeg,
      });
      if (stop.targetId) {
        const matched = MARS_TARGETS.find((t) => t.id === stop.targetId);
        if (matched?.category === 'rover') setShowRovers(true);
      }
    }
  }, []);

  const handleStepTour = useCallback(
    (delta: -1 | 1) => {
      if (!activeTour) return;
      const nextIdx = Math.max(0, Math.min(activeTour.stops.length - 1, activeTourStopIdx + delta));
      setActiveTourStopIdx(nextIdx);
      const stop = activeTour.stops[nextIdx];
      if (stop) {
        globeRef.current?.flyToPose({
          latDeg: stop.latDeg,
          lonDeg: stop.lonDeg,
          altMeters: stop.altMeters,
          headingDeg: stop.headingDeg,
          tiltDeg: stop.tiltDeg,
        });
        if (stop.targetId) {
          const matched = MARS_TARGETS.find((t) => t.id === stop.targetId);
          if (matched?.category === 'rover') setShowRovers(true);
        }
      }
    },
    [activeTour, activeTourStopIdx]
  );

  const handleSearchSelectAndFly = useCallback((target: MarsTarget) => {
    if (target.category === 'satellite') {
      setShowSatellites(true);
    } else if (target.category === 'rover') {
      setShowRovers(true);
    }
    setSelectedTarget(target);
    globeRef.current?.zoomToTarget(target);
  }, []);

  const handleZoomToSurface = useCallback((target: MarsTarget) => {
    globeRef.current?.zoomToTarget(target);
  }, []);

  const handleClearMeasurement = useCallback(() => {
    globeRef.current?.clearMeasurement();
  }, []);

  const handleExitMeasureMode = useCallback(() => {
    globeRef.current?.clearMeasurement();
    setMeasureMode(false);
  }, []);

  const handleToggleMeasure = useCallback(() => {
    setMeasureMode((prev) => {
      const next = !prev;
      if (next) {
        globeRef.current?.clearSurvivalRoute();
        globeRef.current?.clearSiteSelection();
        setRailOpen(false);
        setRouteMode(false);
        setDropPinMode(false);
        setPendingDropPoint(null);
        setSiteAnalysisMode(false);
        setSiteIsDrawing(false);
        setSitePolygon(null);
      }
      return next;
    });
  }, []);

  const handleToggleRouteMode = useCallback(() => {
    setRouteMode((prev) => {
      const next = !prev;
      if (next) {
        globeRef.current?.clearMeasurement();
        globeRef.current?.clearSiteSelection();
        setRailOpen(false);
        setMeasureMode(false);
        setDropPinMode(false);
        setPendingDropPoint(null);
        setSiteAnalysisMode(false);
        setSiteIsDrawing(false);
        setSitePolygon(null);
      }
      return next;
    });
  }, []);

  const handleToggleDropPin = useCallback(() => {
    setDropPinMode((prev) => {
      const next = !prev;
      setPendingDropPoint(null);
      if (next) {
        globeRef.current?.clearMeasurement();
        globeRef.current?.clearSurvivalRoute();
        globeRef.current?.clearSiteSelection();
        setRailOpen(false);
        setMeasureMode(false);
        setRouteMode(false);
        setSiteAnalysisMode(false);
        setSiteIsDrawing(false);
        setSitePolygon(null);
      }
      return next;
    });
  }, []);

  const handleToggleSiteAnalysis = useCallback(() => {
    setSiteAnalysisMode((prev) => {
      const next = !prev;
      if (next) {
        globeRef.current?.clearMeasurement();
        globeRef.current?.clearSurvivalRoute();
        globeRef.current?.clearSiteSelection();
        setRailOpen(false);
        setMeasureMode(false);
        setRouteMode(false);
        setDropPinMode(false);
        setPendingDropPoint(null);
        setSiteIsDrawing(false);
        setSitePolygon(null);
      } else if (!sitePolygon) {
        globeRef.current?.clearSiteSelection();
      }
      return next;
    });
  }, [sitePolygon]);

  const handleConfirmCustomPin = useCallback(
    (name: string) => {
      if (!pendingDropPoint) return;
      const { latDeg, lonDeg, elevMeters } = pendingDropPoint;
      const dose = computeSurfaceRadiationDoseFromElev(elevMeters);
      const radSeverity: MarsTarget['radiationSeverity'] =
        dose >= 0.78 ? 'critical' : dose >= 0.55 ? 'moderate' : 'sheltered';
      const tesTemp = getMarsSurfaceTempC(latDeg, lonDeg, temperatureLs);
      const water = sampleMarsWaterAvailability(latDeg, lonDeg);
      const id = `__custom-pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const shortName = name.length > 22 ? `${name.slice(0, 20).trim()}…` : name;

      const created: MarsTarget = {
        id,
        name,
        shortName,
        category: 'landmark',
        region: 'Saved Workspace Waypoint',
        latitude: latDeg,
        longitude: lonDeg,
        elevationLabel: `${formatSurfaceElevation(elevMeters)} (MDEM/MOLA Aeroid)`,
        elevationMeters: elevMeters,
        surfaceRadiation: `${dose.toFixed(2)} mSv/day (Model) · ${radSeverity === 'critical' ? 'High Exposure' : radSeverity === 'moderate' ? 'Moderate' : 'Sheltered'}`,
        radiationSeverity: radSeverity,
        surfaceTempRange:
          tesTemp !== null ? `${formatMarsSurfaceTempC(tesTemp)} daytime TES` : 'Outside TES coverage',
        missionStatus: 'Saved Locally',
        agency: 'User Waypoint',
        epochOrSol: formatLatLon(latDeg, lonDeg, 2),
        scientificSignificance: `Saved waypoint at ${formatLatLon(latDeg, lonDeg, 3)} (areocentric east-longitude, MOLA aeroid datum). NASA Odyssey surface hydration reads ${water.waterWtPct.toFixed(2)} wt% (${water.source}; ${water.tier}).`,
        searchKeywords: `custom pin saved waypoint ${name}`,
        photoUrl: '',
        photoCaption: `Procedural Martian Surface View · ${name}`,
        survivalNotes: {
          slopeSteepness: 'Inspect local contour relief with Measure & Elevation Profile',
          dustRisk: 'Seasonal Martian airborne dust varies with solar longitude (Ls)',
          radiationLevel: `${dose.toFixed(2)} mSv/day (~${Math.round(dose * 365.25)} mSv/yr) — modeled`,
          thermalRange: formatMarsSurfaceTempC(tesTemp),
          astronautAdvisory: `Hydration potential: ${water.waterWtPct.toFixed(2)} wt% H2O (${water.tier}). Saved locally in this browser and exportable as GeoJSON.`,
        },
        isCustomPin: true,
      };

      setCustomPins((prev) => [created, ...prev]);
      setPendingDropPoint(null);
      setDropPinMode(false);
      setSelectedTarget(created);
    },
    [pendingDropPoint, temperatureLs]
  );

  const handleDeleteCustomPin = useCallback((pinId: string) => {
    setCustomPins((prev) => prev.filter((p) => p.id !== pinId));
    setSelectedTarget((prev) => (prev?.id === pinId ? null : prev));
  }, []);

  const handleCopyShareLink = useCallback(() => {
    const pose = globeRef.current?.getCameraPose() ?? undefined;
    const hash = encodeWorkspaceToHash({
      version: 1,
      mode: workspaceMode,
      baseImagery,
      colorMode,
      verticalExaggeration,
      temperatureLs,
      sunAzimuthDeg: sunAzimuthDeg ?? 0,
      sunShadowEnabled,
      gridEnabled,
      weatherEnabled,
      showSatellites,
      showRovers,
      compareMode,
      compareSplit,
      overlays,
      camera: pose,
    });
    const url = `${window.location.origin}${window.location.pathname}${window.location.search}${hash}`;
    window.history.replaceState(null, '', hash);
    navigator.clipboard?.writeText(url).catch(() => {});
  }, [
    workspaceMode,
    baseImagery,
    colorMode,
    verticalExaggeration,
    temperatureLs,
    sunAzimuthDeg,
    sunShadowEnabled,
    gridEnabled,
    weatherEnabled,
    showSatellites,
    showRovers,
    compareMode,
    compareSplit,
    overlays,
  ]);

  const handleExportGeoJson = useCallback(() => {
    const collection = buildMarsWorkspaceGeoJson({
      customPins,
      measureResult,
      siteResult: siteAnalysisResult,
    });
    triggerTextDownload(
      'mars-workspace.geojson',
      JSON.stringify(collection, null, 2),
      'application/geo+json;charset=utf-8'
    );
  }, [customPins, measureResult, siteAnalysisResult]);

  const handleUploadGeoJson = useCallback((rawText: string, filename: string): string | null => {
    try {
      const collection = parseUploadedGeoJson(rawText);
      setCustomGeoJson({
        id: `byo-${Date.now()}`,
        name: filename.replace(/\.(geo)?json$/i, ''),
        featureCount: collection.features.length,
        raw: collection,
      });
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Invalid GeoJSON file.';
    }
  }, []);

  const handleReselectSiteArea = useCallback(() => {
    globeRef.current?.clearSiteSelection();
    setSiteIsDrawing(false);
    setSitePolygon(null);
    setSiteAnalysisMode(true);
  }, []);

  const handleCloseSiteAnalysis = useCallback(() => {
    globeRef.current?.clearSiteSelection();
    setSiteIsDrawing(false);
    setSitePolygon(null);
    setSiteAnalysisMode(false);
  }, []);

  const handleClearSurvivalRoute = useCallback(() => {
    globeRef.current?.clearSurvivalRoute();
  }, []);

  const handleExitRouteMode = useCallback(() => {
    if (!routeResult) {
      globeRef.current?.clearSurvivalRoute();
    }
    setRouteMode(false);
  }, [routeResult]);

  const handleStartZoomIn = useCallback(() => globeRef.current?.startZoomIn(), []);
  const handleStartZoomOut = useCallback(() => globeRef.current?.startZoomOut(), []);
  const handleStopZoom = useCallback(() => globeRef.current?.stopZoom(), []);
  const handleWheelZoom = useCallback((deltaY: number) => globeRef.current?.wheelZoom(deltaY), []);

  // Keyboard shortcuts: Escape exits active tools/modes/cards, R resets globe
  useEffect(() => {
    if (!hasLaunched) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === 'Escape') {
        if (workspaceMode === 'ground') {
          setWorkspaceMode('explore');
        } else if (pendingDropPoint) {
          setPendingDropPoint(null);
        } else if (dropPinMode) {
          setDropPinMode(false);
        } else if (siteAnalysisMode || sitePolygon) {
          globeRef.current?.clearSiteSelection();
          setSiteIsDrawing(false);
          setSitePolygon(null);
          setSiteAnalysisMode(false);
        } else if (measureMode) {
          globeRef.current?.clearMeasurement();
          setMeasureMode(false);
        } else if (routeMode) {
          if (!routeResult) {
            globeRef.current?.clearSurvivalRoute();
          }
          setRouteMode(false);
        } else if (activeTour) {
          setActiveTour(null);
        } else {
          setSelectedTarget(null);
        }
      } else if (e.key === 'r' || e.key === 'R') {
        globeRef.current?.resetGlobe();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    hasLaunched,
    workspaceMode,
    measureMode,
    routeMode,
    routeResult,
    dropPinMode,
    pendingDropPoint,
    siteAnalysisMode,
    sitePolygon,
    activeTour,
  ]);

  if (!hasLaunched) {
    return <LandingPortal onLaunch={() => setHasLaunched(true)} />;
  }

  const leftCompareLabel =
    baseImagery === 'ctx-grayscale'
      ? 'CTX Grayscale'
      : baseImagery === 'mola-relief'
        ? 'MOLA Hillshade'
        : colorMode === 'true-grayscale'
          ? 'Viking + Raw CTX'
          : 'Natural Color';

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-black text-slate-100">
      {/* 90%+ Full-Viewport 3D Mars Globe */}
      <MarsGlobe
        ref={globeRef}
        selectedTargetId={selectedTarget?.id ?? null}
        mapStyle={mapStyle}
        baseImagery={baseImagery}
        colorMode={colorMode}
        overlays={overlays}
        verticalExaggeration={verticalExaggeration}
        sunAzimuthDeg={sunAzimuthDeg}
        compareMode={compareMode}
        compareSplit={compareSplit}
        customGeoJson={customGeoJson}
        initialCameraPose={initialHashState?.camera}
        temperatureLs={temperatureLs}
        sunShadowEnabled={sunShadowEnabled}
        gridEnabled={gridEnabled}
        telemetryMode={telemetryMode}
        weatherEnabled={weatherEnabled}
        measureMode={measureMode}
        routeMode={routeMode}
        dropPinMode={dropPinMode}
        siteAnalysisMode={siteAnalysisMode}
        customPins={customPins}
        showSatellites={showSatellites}
        showRovers={showRovers}
        liveRovers={liveRovers}
        liveOrbiterElements={liveOrbiterElements}
        onSelectTarget={setSelectedTarget}
        onHeadingChange={setHeadingRad}
        onLiveSatellitesUpdate={setLiveSatellites}
        onCursorTelemetryChange={setCursorTelemetry}
        onCameraTelemetryChange={setCameraTelemetry}
        onMeasureHasPointAChange={setMeasureHasPointA}
        onMeasureLivePreviewChange={setMeasureLivePreview}
        onMeasureResultChange={setMeasureResult}
        onRouteStartChange={setRouteStart}
        onRouteResultChange={setRouteResult}
        onDropPinPoint={setPendingDropPoint}
        onSiteDrawingChange={setSiteIsDrawing}
        onSiteDrawLivePreviewChange={setSiteLivePreview}
        onSitePolygonComplete={setSitePolygon}
        onGlobeReady={setGlobeReady}
        onRenderProgressChange={setRenderProgress}
      />

      {/* Hide all chrome until the globe finishes loading */}
      {globeReady && (
        <>
          {/* Top-Left Floating Search & Quick-Jump Pill */}
          <SearchBar
            onSelectAndFly={handleSearchSelectAndFly}
            liveRovers={liveRovers}
            customPins={customPins}
          />

          {/* Top-Center Unified Workspace Mode Switcher + Data Provenance Honesty Strip */}
          <WorkspaceModeBar
            mode={workspaceMode}
            onChangeMode={handleChangeWorkspaceMode}
            provenanceBadges={provenanceBadges}
          />

          {/* Collapsible Left Workspace Rail (Guided Tours, Strict Layer Stack, Lab & GIS Tools) */}
          <LeftWorkspaceRail
            open={railOpen}
            onToggleOpen={() => setRailOpen((v) => !v)}
            mode={workspaceMode}
            onChangeMode={handleChangeWorkspaceMode}
            baseImagery={baseImagery}
            onChangeBaseImagery={setBaseImagery}
            colorMode={colorMode}
            onChangeColorMode={setColorMode}
            verticalExaggeration={verticalExaggeration}
            onChangeVerticalExaggeration={setVerticalExaggeration}
            overlays={overlays}
            onChangeOverlays={setOverlays}
            temperatureLs={temperatureLs}
            onChangeTemperatureLs={setTemperatureLs}
            weatherEnabled={weatherEnabled}
            onToggleWeather={() => setWeatherEnabled((v) => !v)}
            gridEnabled={gridEnabled}
            onToggleGrid={() => setGridEnabled((v) => !v)}
            showSatellites={showSatellites}
            onToggleSatellites={() => setShowSatellites((v) => !v)}
            showRovers={showRovers}
            onToggleRovers={() => setShowRovers((v) => !v)}
            compareMode={compareMode}
            onChangeCompareMode={setCompareMode}
            customPins={customPins}
            onSelectTarget={handleSearchSelectAndFly}
            onDeleteCustomPin={handleDeleteCustomPin}
            activeTour={activeTour}
            activeTourStopIdx={activeTourStopIdx}
            onStartTour={handleStartTour}
            onStepTour={handleStepTour}
            onExitTour={() => setActiveTour(null)}
            customGeoJson={customGeoJson}
            onUploadGeoJson={handleUploadGeoJson}
            onClearGeoJson={() => setCustomGeoJson(null)}
            onCopyShareLink={handleCopyShareLink}
            onExportGeoJson={handleExportGeoJson}
            onActivateMeasure={handleToggleMeasure}
            onActivateSiteAnalysis={handleToggleSiteAnalysis}
            onActivateRoute={handleToggleRouteMode}
            onActivateDropPin={handleToggleDropPin}
          />

          {/* Split-Screen Swipe Compare Overlay */}
          <SplitCompareOverlay
            compareMode={compareMode}
            splitPosition={compareSplit}
            leftLabel={leftCompareLabel}
            onSplitChange={setCompareSplit}
            onCloseCompare={() => setCompareMode('none')}
          />

          {/* Drop Pin Prompt & Naming Modal */}
          <DropPinOverlay
            dropPinMode={dropPinMode}
            pendingPoint={pendingDropPoint}
            temperatureLs={temperatureLs}
            defaultPinNumber={customPins.length + 1}
            onConfirmPin={handleConfirmCustomPin}
            onCancelPending={() => setPendingDropPoint(null)}
            onExitDropPinMode={() => {
              setPendingDropPoint(null);
              setDropPinMode(false);
            }}
          />

          {/* Pencil Freehand Site Habitability Analysis Banner & Telemetry Card */}
          <SiteAnalysisOverlay
            siteAnalysisMode={siteAnalysisMode}
            isDrawing={siteIsDrawing}
            livePreview={siteLivePreview}
            result={siteAnalysisResult}
            onReselectArea={handleReselectSiteArea}
            onCloseAnalysis={handleCloseSiteAnalysis}
          />

          {/* Geodesic Measure Tool Banner, Live Tooltip & Elevation Cross-Section */}
          <MeasureToolOverlay
            measureMode={measureMode}
            hasPointA={measureHasPointA}
            livePreview={measureLivePreview}
            result={measureResult}
            onClearMeasurement={handleClearMeasurement}
            onExitMeasureMode={handleExitMeasureMode}
          />

          {/* Optimal Astronaut Survival Pathfinder Banner & Telemetry Card */}
          <SurvivalRouteOverlay
            routeMode={routeMode}
            startPoint={routeStart}
            routeResult={routeResult}
            onClearRoute={handleClearSurvivalRoute}
            onExitRouteMode={handleExitRouteMode}
          />

          {/* Left-Margin Toggle Buttons for Satellites & Rovers */}
          <LeftMarginControls
            showSatellites={showSatellites}
            showRovers={showRovers}
            onToggleSatellites={() => {
              setShowSatellites((prev) => {
                const next = !prev;
                if (!next) {
                  setSelectedTarget((sel) => (sel?.category === 'satellite' ? null : sel));
                }
                return next;
              });
            }}
            onToggleRovers={() => {
              setShowRovers((prev) => {
                const next = !prev;
                if (!next) {
                  setSelectedTarget((sel) => (sel?.category === 'rover' ? null : sel));
                }
                return next;
              });
            }}
          />

          {/* Bottom Telemetry & Time Bar (Areocentric Coords, Aeroid, LST, VE, Sun Azimuth, Scale) */}
          <CursorTelemetryPill
            telemetry={cursorTelemetry}
            cameraTelemetry={cameraTelemetry}
            renderProgress={renderProgress}
            verticalExaggeration={verticalExaggeration}
            onChangeVerticalExaggeration={setVerticalExaggeration}
            sunAzimuthDeg={sunAzimuthDeg}
            onChangeSunAzimuthDeg={setSunAzimuthDeg}
            temperatureLs={temperatureLs}
          />

          {/* Bottom-Center Quick Map Style Switcher (symmetric 3-col grid per AGENTS.md) */}
          <MapStyleBar
            mapStyle={mapStyle}
            onChangeMapStyle={handleChangeMapStyle}
            temperatureLs={temperatureLs}
            onTemperatureLsChange={setTemperatureLs}
            gridEnabled={gridEnabled}
            onToggleGrid={() => setGridEnabled((enabled) => !enabled)}
            dropPinMode={dropPinMode}
            onToggleDropPin={handleToggleDropPin}
            weatherEnabled={weatherEnabled}
            onToggleWeather={() => setWeatherEnabled((prev) => !prev)}
            siteAnalysisMode={siteAnalysisMode}
            onToggleSiteAnalysis={handleToggleSiteAnalysis}
          />

          {/* Bottom-Right Compact Navigation Controls */}
          <NavControls
            headingRad={headingRad}
            tiltDeg={cameraTelemetry?.tiltDeg ?? 0}
            cameraAltitudeMeters={cameraTelemetry?.altitudeAboveEllipsoidMeters ?? null}
            measureMode={measureMode}
            routeMode={routeMode}
            sunShadowEnabled={sunShadowEnabled}
            shadowsAllowed={
              !overlays.temperature.visible &&
              !overlays.radiation.visible &&
              !overlays.elevation.visible &&
              !overlays.water.visible
            }
            onToggleMeasure={handleToggleMeasure}
            onToggle3DView={() => globeRef.current?.toggle3DView()}
            onToggleRouteMode={handleToggleRouteMode}
            onStartZoomIn={handleStartZoomIn}
            onStartZoomOut={handleStartZoomOut}
            onStopZoom={handleStopZoom}
            onWheelZoom={handleWheelZoom}
            onResetNorth={() => globeRef.current?.resetNorth()}
            onResetGlobe={() => globeRef.current?.resetGlobe()}
            onSetTilt={(tiltDeg) => globeRef.current?.setCameraTilt(tiltDeg)}
            onSetHeading={(headingDeg) => globeRef.current?.setCameraHeading(headingDeg)}
            onToggleSunShadow={() => setSunShadowEnabled((enabled) => !enabled)}
          />

          {/* Right Context Inspector Drawer (Metadata, Elevation Transect, Citation Copy, Compare, Ground View) */}
          {selectedTarget && (
            <TargetInfoCard
              target={selectedTarget}
              temperatureLs={temperatureLs}
              liveSatellite={liveSatellites[selectedTarget.id]}
              liveRover={liveRovers[selectedTarget.id]}
              liveOrbiter={liveOrbiterElements[selectedTarget.id]}
              weatherEnabled={weatherEnabled}
              weatherStation={weatherStations.find((s) => s.targetId === selectedTarget.id)}
              telemetryMode={telemetryMode}
              onChangeTelemetryMode={setTelemetryMode}
              onZoomToSurface={handleZoomToSurface}
              onEnterGroundView={(target) => {
                setSelectedTarget(target);
                setWorkspaceMode('ground');
              }}
              onToggleCompareSplit={(cmp) =>
                setCompareMode((cur) => (cur === cmp ? 'none' : cmp))
              }
              onDeleteCustomPin={handleDeleteCustomPin}
              onClose={() => setSelectedTarget(null)}
            />
          )}

          {/* Ground View — Anchored 360° Rover & Lander Panorama Sub-Viewer */}
          <GroundViewModal
            open={workspaceMode === 'ground'}
            selectedTargetId={selectedTarget?.id ?? null}
            onSelectSiteTarget={(targetId) => {
              const target = MARS_TARGETS.find((t) => t.id === targetId);
              if (target) {
                setSelectedTarget(target);
                globeRef.current?.zoomToTarget(target);
              }
            }}
            onReturnToOrbit={() => setWorkspaceMode('explore')}
          />

          {/* Top-Right 3-Dot Menu */}
          <InfoMenu hasTargetCardOpen={Boolean(selectedTarget)} />

          {/* Non-intrusive offline status badge */}
          <OfflineIndicator />
        </>
      )}
    </main>
  );
}
