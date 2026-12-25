import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  CATEGORY_COLORS,
  MARS_CONSTANTS,
  MARS_TARGETS,
  MarsTarget,
  TelemetryMode,
} from '../data/marsData';
import { getLocationAreaInfo } from '../data/marsFeatureOutlines';
import {
  HYPOTHESIS_ZONES,
  SCALE_ANCHORS,
  projectScaleAnchorToMars,
} from '../globe/marsGuidesAndAnchors';
import {
  BaseImageryId,
  CameraPose,
  CompareLayerMode,
  CustomGeoJsonOverlay,
  DEFAULT_OVERLAYS,
  OpticalColorMode,
  VerticalExaggeration,
  WorkspaceOverlays,
} from '../globe/marsLayerTypes';
import {
  createMarsHybridTerrainProvider,
  sampleBestElevationMeters,
} from '../globe/marsTerrainProvider';
import { LiveOrbiterElements } from '../services/marsOrbiterSync';
import { RoverTelemetryFix } from '../services/marsRoverTelemetry';
import { CesiumEntity, CesiumImageryLayer, CesiumViewer } from '../types/cesium';
import {
  SpacecraftModelSpec,
  computeSatelliteCartesian,
  createGlowPinDataUri,
  getRoverModelSpec,
  getSatelliteModelSpec,
  sampleSatelliteOrbitArc,
} from '../utils/marsMath';
import {
  RouteEndpoint,
  SurvivalRouteResult,
  computeOptimalSurvivalRoute,
  wrapLongitudeDeg,
} from '../utils/marsPathfinder';
import {
  formatMarsSurfaceTempC,
  getMarsSurfaceTempC,
} from '../utils/marsOverlayMaps';
import {
  SitePolygonVertex,
  computePolygonMetricsKm,
  unwrapPolygonRing,
} from '../utils/marsWaterModel';
import { getGlobalMarsCloudCanvas } from '../utils/marsClouds';
import { loadMolaMegdrRaster } from '../utils/molaMegdr';

const sampleElevationAt = (lonDeg: number, latDeg: number): number =>
  sampleBestElevationMeters(latDeg, lonDeg);
import { createMarsProceduralImageryProvider } from '../utils/marsTiledProviders';
import {
  substituteVikingColorOnTile,
  warmVikingGlobalColorAtlas,
} from '../utils/vikingColorSampler';
import { CameraTelemetry, CursorTelemetry } from './CursorTelemetryPill';
import { DroppedPinCandidate } from './DropPinOverlay';
import { MapStyleMode } from './MapStyleBar';
import { LiveMeasurePreview, MeasureResult } from './MeasureToolOverlay';
import { LiveSiteDrawPreview } from './SiteAnalysisOverlay';

export interface LiveSatellitePosition {
  latDeg: number;
  lonDeg: number;
  altKm: number;
  velocityKmS: number;
  source?: LiveOrbiterElements['source'];
}

export interface MarsGlobeHandle {
  zoomToLocation: (lat: number, lon: number, alt?: number) => void;
  zoomToTarget: (target: MarsTarget) => void;
  flyToPose: (pose: CameraPose) => void;
  getCameraPose: () => CameraPose | null;
  startZoomIn: () => void;
  startZoomOut: () => void;
  stopZoom: () => void;
  wheelZoom: (deltaY: number) => void;
  toggle3DView: () => void;
  setCameraTilt: (tiltDeg: number) => void;
  setCameraHeading: (headingDeg: number) => void;
  resetNorth: () => void;
  resetGlobe: () => void;
  clearMeasurement: () => void;
  clearSurvivalRoute: () => void;
  clearSiteSelection: () => void;
}

interface MarsGlobeProps {
  selectedTargetId: string | null;
  mapStyle: MapStyleMode;
  baseImagery?: BaseImageryId;
  colorMode?: OpticalColorMode;
  overlays?: WorkspaceOverlays;
  verticalExaggeration?: VerticalExaggeration;
  sunAzimuthDeg?: number | null;
  compareMode?: CompareLayerMode;
  compareSplit?: number;
  customGeoJson?: CustomGeoJsonOverlay | null;
  initialCameraPose?: CameraPose;
  temperatureLs: number;
  sunShadowEnabled: boolean;
  gridEnabled: boolean;
  telemetryMode: TelemetryMode;
  weatherEnabled: boolean;
  measureMode: boolean;
  routeMode: boolean;
  dropPinMode: boolean;
  siteAnalysisMode: boolean;
  customPins: MarsTarget[];
  showSatellites: boolean;
  showRovers: boolean;
  liveRovers: Record<string, RoverTelemetryFix>;
  liveOrbiterElements: Record<string, LiveOrbiterElements>;
  onSelectTarget: (target: MarsTarget | null) => void;
  onHeadingChange: (headingRad: number) => void;
  onLiveSatellitesUpdate: (positions: Record<string, LiveSatellitePosition>) => void;
  onCursorTelemetryChange: (telemetry: CursorTelemetry | null) => void;
  onCameraTelemetryChange: (telemetry: CameraTelemetry | null) => void;
  onMeasureHasPointAChange: (hasPointA: boolean) => void;
  onMeasureLivePreviewChange: (preview: LiveMeasurePreview | null) => void;
  onMeasureResultChange: (result: MeasureResult | null) => void;
  onRouteStartChange: (start: RouteEndpoint | null) => void;
  onRouteResultChange: (result: SurvivalRouteResult | null) => void;
  onDropPinPoint: (point: DroppedPinCandidate) => void;
  onSiteDrawingChange: (isDrawing: boolean) => void;
  onSiteDrawLivePreviewChange: (preview: LiveSiteDrawPreview | null) => void;
  onSitePolygonComplete: (vertices: SitePolygonVertex[]) => void;
  onGlobeReady?: (ready: boolean) => void;
  onRenderProgressChange?: (progressPct: number | null) => void;
}

const PRIMARY_GLOBAL_LANDMARK_IDS = new Set([
  'olympus-mons',
  'valles-marineris',
  'hellas-planitia',
  'arcadia-planitia',
  'gale-crater',
  'north-polar-cap',
  'south-polar-cap',
  'tharsis-montes',
  'syrtis-major',
  'argyre-planitia',
  'korolev-crater',
  'noctis-labyrinths',
  'elysium-planitia',
  'utopia-planitia',
  'amazonis-planitia',
  'chryse-planitia',
  'airy-zero',
]);

const PRIMARY_GLOBAL_SATELLITE_IDS = new Set([
  'mro',
  'maven',
  'odyssey',
  'mars-express',
  'tgo',
  'hope',
  'mgs',
  'tianwen-1',
  'mangalyaan',
  'mars-relay-eq1',
]);

const PRIMARY_GLOBAL_ROVER_IDS = new Set([
  'perseverance',
  'curiosity',
  'zhurong',
  'opportunity',
  'spirit',
  'insight',
  'phoenix',
  'viking-1',
  'viking-2',
  'pathfinder',
  'beagle-2',
  'mars-3',
  'schiaparelli',
  'ingenuity',
  'rosalind-franklin',
]);

const MARS_TERRAIN_VERTICAL_EXAGGERATION = 1.0;

// Astronomical starfield: CesiumJS's built-in Tycho-2 star catalog cubemap (derived from the
// Hipparcos / Tycho-2 catalogues, NASA/Goddard SVS). Faces are resolved against the same Cesium
// CDN release that index.html loads so the skybox never requests a missing local asset.
const CESIUM_CDN_RELEASE_BASE =
  'https://cesium.com/downloads/cesiumjs/releases/1.124/Build/Cesium/';
const TYCHO_STARFIELD_SKYBOX_BASE = `${CESIUM_CDN_RELEASE_BASE}Assets/Textures/SkyBox/tycho2t3_80_`;

const MIN_CAMERA_HEIGHT_METERS = 1000;
const COLOR_SUBSTITUTION_MAX_ALTITUDE_METERS = 400_000;
// Closer global framing to match the default Mars overview shown in the app reference.
const DEFAULT_CAMERA_HEIGHT_METERS = 20_000_000;
const MAX_CAMERA_HEIGHT_METERS = 23_000_000;
const SURFACE_SECONDARY_PIN_MAX_DIST_METERS = 4_800_000;
const CAMERA_INPUT_SENSITIVITY_MULTIPLIER = 0.6;
const ZOOM_SPEED_MULTIPLIER = 4.0;

// Rendering performance tuning: cap the WebGL backbuffer on High-DPI displays and relax
// tile detail on constrained (touch/mobile) devices so camera gliding holds 60 FPS.
const DESKTOP_MAX_RESOLUTION_SCALE = 1.25;
const MOBILE_RESOLUTION_SCALE = 1.0;
const DESKTOP_MAXIMUM_SCREEN_SPACE_ERROR = 2;
const MOBILE_MAXIMUM_SCREEN_SPACE_ERROR = 2.5;
// Disable FXAA (a full-screen post-process pass) once sustained frame rate falls below this.
const FXAA_DISABLE_FPS_THRESHOLD = 55;
const FPS_SAMPLE_WINDOW_MS = 1000;
// Cap React state churn driven by the render loop to ~10-15 updates/second.
const HEADING_THROTTLE_MS = 100;
const CURSOR_PICK_THROTTLE_MS = 66;

const isMobileOrTouchDevice = (): boolean => {
  if (typeof window === 'undefined') return false;
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const touchCapable = 'ontouchstart' in window || (navigator.maxTouchPoints ?? 0) > 0;
  return coarsePointer || touchCapable;
};

const CTX_BASE_MAX_ALPHA = 0.92;
const CTX_CLOSE_MAX_ALPHA = 0.96;
const CTX_FADE_START_METERS = COLOR_SUBSTITUTION_MAX_ALTITUDE_METERS;
const CTX_FULL_ALPHA_METERS = 35_000;

function getCtxFadeAlpha(cameraHeightMeters: number, closeHiriseT = 0): number {
  if (cameraHeightMeters >= COLOR_SUBSTITUTION_MAX_ALTITUDE_METERS) return 0;
  const progress = Math.max(
    0,
    Math.min(
      1,
      (CTX_FADE_START_METERS - cameraHeightMeters) /
        (CTX_FADE_START_METERS - CTX_FULL_ALPHA_METERS)
    )
  );
  // Smooth S-curve fade for zero pop-in during fast zoom; carries exact Viking colors smoothly to surface
  const smooth = progress * progress * (3 - 2 * progress);
  const maxAlpha = CTX_BASE_MAX_ALPHA + (CTX_CLOSE_MAX_ALPHA - CTX_BASE_MAX_ALPHA) * closeHiriseT;
  return maxAlpha * smooth;
}

// Selective close-range MRO HiRISE (~0.25 m/px) mosaics from NASA Mars Trek.
// Bounded strictly to each mission site's WMTS footprint and colorized dynamically from Viking.
const HIRISE_MAX_ALPHA = 0.96;
const HIRISE_FADE_START_METERS = 140_000;
const HIRISE_FULL_ALPHA_METERS = 6_000;

interface HiriseSiteLayerConfig {
  id: string;
  layer: string;
  bbox: [number, number, number, number];
  maxLevel: number;
}

const HIRISE_SELECTIVE_SITES: HiriseSiteLayerConfig[] = [
  {
    id: 'jezero-perseverance',
    layer: 'JEZ_hirise_soc_006_orthoMosaic_25cm_Eqc_latTs0_lon0_first_dd',
    bbox: [77.2229331, 18.3067994, 77.583964, 18.669315],
    maxLevel: 17,
  },
  {
    id: 'gale-curiosity',
    layer: 'curiosity_hirise_mosaic',
    bbox: [137.1224669, -4.9254743, 137.7298129, -4.2489588],
    maxLevel: 16,
  },
  {
    id: 'meridiani-opportunity',
    layer: 'opportunity_hirise_mosaic',
    bbox: [-5.5964391, -2.7513281, -4.9954112, -1.8994384],
    maxLevel: 17,
  },
  {
    id: 'gusev-spirit',
    layer: 'spirit_hirise_mosaic',
    bbox: [175.4278511, -14.6925026, 175.5858031, -14.5357546],
    maxLevel: 17,
  },
  {
    id: 'elysium-insight',
    layer: 'ESP_058005_1845_RED_spline_rect',
    bbox: [135.5687727, 4.3304903, 135.6963018, 4.6680121],
    maxLevel: 17,
  },
  {
    id: 'vastitas-phoenix',
    layer: 'phoenix_hirise_mosaic',
    bbox: [-125.8898226, 68.165978, -125.6607922, 68.2499439],
    maxLevel: 16,
  },
  {
    id: 'aresvallis-pathfinder',
    layer: 'sojourner_hirise_mosaic',
    bbox: [-33.2879718, 19.0227898, -33.208734, 19.1598471],
    maxLevel: 16,
  },
  {
    id: 'chryse-viking1',
    layer: 'PSP_001521_2025_RED',
    bbox: [-48.0315109, 22.0911996, -47.8627669, 22.4608596],
    maxLevel: 17,
  },
  {
    id: 'utopia-viking2',
    layer: 'PSP_001501_2280_RED',
    bbox: [134.1990102, 47.5633533, 134.3996328, 47.7836251],
    maxLevel: 16,
  },
];

function getHiriseFadeAlpha(cameraHeightMeters: number): number {
  if (
    cameraHeightMeters >= COLOR_SUBSTITUTION_MAX_ALTITUDE_METERS ||
    cameraHeightMeters >= HIRISE_FADE_START_METERS
  ) {
    return 0;
  }
  if (cameraHeightMeters <= HIRISE_FULL_ALPHA_METERS) return HIRISE_MAX_ALPHA;
  const progress =
    (HIRISE_FADE_START_METERS - cameraHeightMeters) /
    (HIRISE_FADE_START_METERS - HIRISE_FULL_ALPHA_METERS);
  const smooth = progress * progress * (3 - 2 * progress);
  return HIRISE_MAX_ALPHA * smooth;
}

// Clouds: full at high altitude, progressive fade as the camera zooms in.
const CLOUDS_MAX_ALPHA = 0.48;
const CLOUDS_FADE_START_METERS = 3_500_000; // begin fading below ~3500 km
const CLOUDS_FADE_END_METERS = 250_000; // fully gone near surface
const CLOUD_SHELL_ALTITUDE_METERS = 58_000;
const ATMOSPHERE_SHELL_ALTITUDE_METERS = 310_000;
const ATMOSPHERE_FULL_VISIBLE_METERS = 38_000;
const ATMOSPHERE_FADE_OUT_METERS = 160_000;
const ORBITAL_HORIZON_RIM_START_METERS = 2_000_000;

function getCloudFadeAlpha(cameraHeightMeters: number): number {
  if (cameraHeightMeters >= CLOUDS_FADE_START_METERS) return CLOUDS_MAX_ALPHA;
  if (cameraHeightMeters <= CLOUDS_FADE_END_METERS) return 0;
  const progress =
    (cameraHeightMeters - CLOUDS_FADE_END_METERS) /
    (CLOUDS_FADE_START_METERS - CLOUDS_FADE_END_METERS);
  const smooth = progress * progress * (3 - 2 * progress);
  return CLOUDS_MAX_ALPHA * smooth;
}

// Retain authentic original NASA Viking color across every altitude without spontaneous hue/tint shifts.
// High-resolution CTX (5m) and HiRISE (25cm) tiles substitute Viking's exact local RGB color per coordinate.
const SURFACE_RED_TINT_START_METERS = 500_000;
const SURFACE_RED_TINT_FULL_METERS = 1_500;
const SURFACE_RED_TINT_MAX_ALPHA = 0.0;
const SURFACE_RED_TINT_CLOSE_ALPHA = 0.0;
const HIRISE_COLOR_MATCH_START_METERS = 160_000;
const HIRISE_COLOR_MATCH_FULL_METERS = 12_000;

const OPTICAL_COLOR_FAR = {
  hue: 0.0,
  contrast: 1.04,
  brightness: 1.0,
  saturation: 1.02,
  gamma: 0.98,
};
const CTX_COLOR_FAR = {
  hue: 0.0,
  contrast: 1.04,
  brightness: 1.0,
  saturation: 1.02,
  gamma: 0.98,
};

function getSurfaceRedTintProgress(clearanceMeters: number): number {
  if (clearanceMeters >= SURFACE_RED_TINT_START_METERS) return 0;
  if (clearanceMeters <= SURFACE_RED_TINT_FULL_METERS) return 1;
  const progress =
    (SURFACE_RED_TINT_START_METERS - clearanceMeters) /
    (SURFACE_RED_TINT_START_METERS - SURFACE_RED_TINT_FULL_METERS);
  return progress * progress * (3 - 2 * progress);
}

function getCloseHiriseMatchProgress(clearanceMeters: number): number {
  if (clearanceMeters >= HIRISE_COLOR_MATCH_START_METERS) return 0;
  if (clearanceMeters <= HIRISE_COLOR_MATCH_FULL_METERS) return 1;
  const progress =
    (HIRISE_COLOR_MATCH_START_METERS - clearanceMeters) /
    (HIRISE_COLOR_MATCH_START_METERS - HIRISE_COLOR_MATCH_FULL_METERS);
  return progress * progress * (3 - 2 * progress);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function applyOpticalColorForAltitude(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  layer: any,
  _surfaceRedT: number,
  _closeHiriseT: number,
  isOpticalMode: boolean
): void {
  if (!layer) return;
  if (!isOpticalMode) {
    layer.hue = 0.0;
    layer.contrast = 1.25;
    layer.brightness = 0.3;
    layer.saturation = 0.15;
    layer.gamma = 0.9;
    return;
  }
  layer.hue = OPTICAL_COLOR_FAR.hue;
  layer.saturation = OPTICAL_COLOR_FAR.saturation;
  layer.contrast = OPTICAL_COLOR_FAR.contrast;
  layer.brightness = OPTICAL_COLOR_FAR.brightness;
  layer.gamma = OPTICAL_COLOR_FAR.gamma;
}

function applyCtxColorForAltitude(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  layer: any,
  _cameraHeightMeters: number,
  _closeHiriseT = 0
): void {
  if (!layer) return;
  layer.hue = CTX_COLOR_FAR.hue;
  layer.contrast = CTX_COLOR_FAR.contrast;
  layer.brightness = CTX_COLOR_FAR.brightness;
  layer.saturation = CTX_COLOR_FAR.saturation;
  layer.gamma = CTX_COLOR_FAR.gamma;
}

function getTargetPinLabel(
  target: MarsTarget,
  weatherEnabled: boolean,
  temperatureLs: number,
  latitudeDeg = target.latitude,
  longitudeDeg = target.longitude
): string {
  if (!weatherEnabled) return target.shortName;
  return `${target.shortName} • ${formatMarsSurfaceTempC(
    getMarsSurfaceTempC(latitudeDeg, longitudeDeg, temperatureLs)
  )}`;
}

interface TriangulatedLatLonMesh {
  vertices: Array<{ latDeg: number; lonDeg: number }>;
  triangles: Array<[number, number, number]>;
}

function triangulateFreehandMarsPolygon(rawVertices: SitePolygonVertex[]): TriangulatedLatLonMesh | null {
  const unwrapped = unwrapPolygonRing(rawVertices);
  if (unwrapped.length < 3) return null;

  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const v of unwrapped) {
    if (v.latDeg < minLat) minLat = v.latDeg;
    if (v.latDeg > maxLat) maxLat = v.latDeg;
    if (v.lonDeg < minLon) minLon = v.lonDeg;
    if (v.lonDeg > maxLon) maxLon = v.lonDeg;
  }
  const diag = Math.hypot(maxLon - minLon, maxLat - minLat);
  if (diag < 1e-6) return null;

  // Deduplicate only near-identical samples so curves and corners stay sharp
  const minVertSep = diag * 0.0015;
  let cleaned: Array<{ latDeg: number; lonDeg: number }> = [];
  for (const v of unwrapped) {
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(v.lonDeg - prev.lonDeg, v.latDeg - prev.latDeg) >= minVertSep) {
      cleaned.push({ latDeg: v.latDeg, lonDeg: v.lonDeg });
    }
  }
  if (
    cleaned.length > 3 &&
    Math.hypot(
      cleaned[0].lonDeg - cleaned[cleaned.length - 1].lonDeg,
      cleaned[0].latDeg - cleaned[cleaned.length - 1].latDeg
    ) < minVertSep
  ) {
    cleaned.pop();
  }
  if (cleaned.length < 3) return null;

  // For ultra-dense 2px freehand traces, simplify only the internal fill mesh above 260 points
  // using Ramer-Douglas-Peucker so sharp corners/curves hold while ear-clipping stays < 2ms.
  if (cleaned.length > 260) {
    const perpDist = (
      p: { latDeg: number; lonDeg: number },
      a: { latDeg: number; lonDeg: number },
      b: { latDeg: number; lonDeg: number }
    ) => {
      const dx = b.lonDeg - a.lonDeg;
      const dy = b.latDeg - a.latDeg;
      const lenSq = dx * dx + dy * dy;
      if (lenSq <= 1e-18) return Math.hypot(p.lonDeg - a.lonDeg, p.latDeg - a.latDeg);
      const t = Math.max(0, Math.min(1, ((p.lonDeg - a.lonDeg) * dx + (p.latDeg - a.latDeg) * dy) / lenSq));
      return Math.hypot(p.lonDeg - (a.lonDeg + t * dx), p.latDeg - (a.latDeg + t * dy));
    };
    const rdpFilter = (pts: Array<{ latDeg: number; lonDeg: number }>, eps: number) => {
      const keep = new Uint8Array(pts.length);
      keep[0] = 1;
      keep[pts.length - 1] = 1;
      const stack: Array<[number, number]> = [[0, pts.length - 1]];
      while (stack.length > 0) {
        const [start, end] = stack.pop()!;
        if (end - start <= 1) continue;
        let maxD = -1;
        let maxIdx = -1;
        for (let i = start + 1; i < end; i++) {
          const d = perpDist(pts[i], pts[start], pts[end]);
          if (d > maxD) {
            maxD = d;
            maxIdx = i;
          }
        }
        if (maxD > eps && maxIdx !== -1) {
          keep[maxIdx] = 1;
          stack.push([start, maxIdx], [maxIdx, end]);
        }
      }
      return pts.filter((_, idx) => keep[idx] === 1);
    };
    let eps = diag * 0.0018;
    let simplified = cleaned;
    for (let iter = 0; iter < 8 && simplified.length > 240; iter++) {
      simplified = rdpFilter(cleaned, eps);
      eps *= 1.45;
    }
    if (simplified.length >= 3) {
      cleaned = simplified;
    }
  }

  // Ensure counter-clockwise orientation
  let signedArea2 = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const a = cleaned[i];
    const b = cleaned[(i + 1) % cleaned.length];
    signedArea2 += a.lonDeg * b.latDeg - b.lonDeg * a.latDeg;
  }
  if (Math.abs(signedArea2) < 1e-12) return null;
  if (signedArea2 < 0) cleaned.reverse();

  const cross2 = (
    a: { lonDeg: number; latDeg: number },
    b: { lonDeg: number; latDeg: number },
    c: { lonDeg: number; latDeg: number }
  ) => (b.lonDeg - a.lonDeg) * (c.latDeg - a.latDeg) - (b.latDeg - a.latDeg) * (c.lonDeg - a.lonDeg);

  const pointInTri = (
    p: { lonDeg: number; latDeg: number },
    a: { lonDeg: number; latDeg: number },
    b: { lonDeg: number; latDeg: number },
    c: { lonDeg: number; latDeg: number }
  ) => {
    const c1 = cross2(a, b, p);
    const c2 = cross2(b, c, p);
    const c3 = cross2(c, a, p);
    return c1 >= -1e-11 && c2 >= -1e-11 && c3 >= -1e-11;
  };

  const remaining = cleaned.map((_, idx) => idx);
  const baseTriangles: Array<[number, number, number]> = [];
  let guard = 0;
  const maxIterations = cleaned.length * cleaned.length + 16;

  while (remaining.length > 3 && guard < maxIterations) {
    guard++;
    let earClipped = false;
    for (let i = 0; i < remaining.length; i++) {
      const iPrev = remaining[(i - 1 + remaining.length) % remaining.length];
      const iCurr = remaining[i];
      const iNext = remaining[(i + 1) % remaining.length];
      const a = cleaned[iPrev];
      const b = cleaned[iCurr];
      const c = cleaned[iNext];
      if (cross2(a, b, c) <= 1e-12) continue;

      let containsOther = false;
      for (let k = 0; k < remaining.length; k++) {
        const idxTest = remaining[k];
        if (idxTest === iPrev || idxTest === iCurr || idxTest === iNext) continue;
        if (pointInTri(cleaned[idxTest], a, b, c)) {
          containsOther = true;
          break;
        }
      }
      if (containsOther) continue;

      baseTriangles.push([iPrev, iCurr, iNext]);
      remaining.splice(i, 1);
      earClipped = true;
      break;
    }
    if (!earClipped) break;
  }

  if (remaining.length === 3) {
    baseTriangles.push([remaining[0], remaining[1], remaining[2]]);
  } else if (remaining.length > 3) {
    // Graceful centroid fan fallback for self-intersecting user scribbles
    let cLat = 0;
    let cLon = 0;
    for (const idx of remaining) {
      cLat += cleaned[idx].latDeg;
      cLon += cleaned[idx].lonDeg;
    }
    const centerIdx = cleaned.length;
    cleaned.push({ latDeg: cLat / remaining.length, lonDeg: cLon / remaining.length });
    for (let i = 0; i < remaining.length; i++) {
      baseTriangles.push([centerIdx, remaining[i], remaining[(i + 1) % remaining.length]]);
    }
  }

  if (baseTriangles.length === 0) return null;

  // Subdivide triangles on Mars surface so large/concave shapes hug terrain & globe curvature cleanly
  const outVertices = cleaned.slice();
  const midpointCache = new Map<string, number>();
  const getMidpoint = (i0: number, i1: number): number => {
    const key = i0 < i1 ? `${i0}:${i1}` : `${i1}:${i0}`;
    const existing = midpointCache.get(key);
    if (existing !== undefined) return existing;
    const v0 = outVertices[i0];
    const v1 = outVertices[i1];
    const nextIdx = outVertices.length;
    outVertices.push({
      latDeg: (v0.latDeg + v1.latDeg) * 0.5,
      lonDeg: (v0.lonDeg + v1.lonDeg) * 0.5,
    });
    midpointCache.set(key, nextIdx);
    return nextIdx;
  };

  let tris = baseTriangles;
  const maxEdgeLen = Math.max(diag * 0.11, 1e-4);
  for (let pass = 0; pass < 3 && tris.length < 900; pass++) {
    const nextTris: Array<[number, number, number]> = [];
    let didSplit = false;
    for (const [i0, i1, i2] of tris) {
      const v0 = outVertices[i0];
      const v1 = outVertices[i1];
      const v2 = outVertices[i2];
      const d01 = Math.hypot(v1.lonDeg - v0.lonDeg, v1.latDeg - v0.latDeg);
      const d12 = Math.hypot(v2.lonDeg - v1.lonDeg, v2.latDeg - v1.latDeg);
      const d20 = Math.hypot(v0.lonDeg - v2.lonDeg, v0.latDeg - v2.latDeg);
      if (Math.max(d01, d12, d20) > maxEdgeLen && nextTris.length + tris.length < 1150) {
        const m01 = getMidpoint(i0, i1);
        const m12 = getMidpoint(i1, i2);
        const m20 = getMidpoint(i2, i0);
        nextTris.push([i0, m01, m20], [m01, i1, m12], [m20, m12, i2], [m01, m12, m20]);
        didSplit = true;
      } else {
        nextTris.push([i0, i1, i2]);
      }
    }
    tris = nextTris;
    if (!didSplit) break;
  }

  return { vertices: outVertices, triangles: tris };
}

export const MarsGlobe = forwardRef<MarsGlobeHandle, MarsGlobeProps>(function MarsGlobe(
  {
    selectedTargetId,
    mapStyle,
    baseImagery = 'viking-natural',
    colorMode = 'natural-enhanced',
    overlays = DEFAULT_OVERLAYS,
    verticalExaggeration = 1,
    sunAzimuthDeg = null,
    compareMode = 'none',
    compareSplit = 0.5,
    customGeoJson = null,
    initialCameraPose,
    temperatureLs,
    sunShadowEnabled,
    gridEnabled,
    telemetryMode,
    weatherEnabled,
    measureMode,
    routeMode,
    dropPinMode,
    siteAnalysisMode,
    customPins,
    showSatellites,
    showRovers,
    liveRovers,
    liveOrbiterElements,
    onSelectTarget,
    onHeadingChange,
    onLiveSatellitesUpdate,
    onCursorTelemetryChange,
    onCameraTelemetryChange,
    onMeasureHasPointAChange,
    onMeasureLivePreviewChange,
    onMeasureResultChange,
    onRouteStartChange,
    onRouteResultChange,
    onDropPinPoint,
    onSiteDrawingChange,
    onSiteDrawLivePreviewChange,
    onSitePolygonComplete,
    onGlobeReady,
    onRenderProgressChange,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelOverlayRef = useRef<HTMLDivElement | null>(null);
  const visibleDomLabelHitsRef = useRef<
    Array<{ targetId: string; left: number; right: number; top: number; bottom: number }>
  >([]);
  const viewerRef = useRef<CesiumViewer | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const marsEllipsoidRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const marsTilingSchemeRef = useRef<any>(null);

  const vikingLayerRef = useRef<CesiumImageryLayer | null>(null);
  const ctxLayerRef = useRef<CesiumImageryLayer | null>(null);
  const ctxRawLayerRef = useRef<CesiumImageryLayer | null>(null);
  const hiriseLayersRef = useRef<CesiumImageryLayer[]>([]);
  const redTintLayerRef = useRef<CesiumImageryLayer | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cloudShellPrimitiveRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const horizonAtmospherePrimitiveRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const horizonSoftenerStageRef = useRef<any>(null);
  const cloudModeBlendRef = useRef<number>(mapStyle === 'optical' ? 1 : 0);
  const reliefShadeLayerRef = useRef<CesiumImageryLayer | null>(null);
  const temperatureLayerRef = useRef<CesiumImageryLayer | null>(null);
  const loadedTemperatureLsRef = useRef<number | null>(null);
  const radiationLayerRef = useRef<CesiumImageryLayer | null>(null);
  const elevationLayerRef = useRef<CesiumImageryLayer | null>(null);
  const waterLayerRef = useRef<CesiumImageryLayer | null>(null);
  const gridEntitiesRef = useRef<CesiumEntity[]>([]);
  const scaleAnchorEntitiesRef = useRef<CesiumEntity[]>([]);
  const footprintEntitiesRef = useRef<CesiumEntity[]>([]);
  const hypothesisEntitiesRef = useRef<CesiumEntity[]>([]);
  const customGeoJsonEntitiesRef = useRef<CesiumEntity[]>([]);
  const rebuildGridRef = useRef<((enabled: boolean, exaggeration: number) => void) | null>(null);
  const cameraAnimationFrameRef = useRef<number | null>(null);
  const layerTransitionFrameRef = useRef<number | null>(null);
  const lastCursorPositionRef = useRef<{ x: number; y: number } | null>(null);
  const selectedRegionEntityRef = useRef<CesiumEntity | null>(null);
  const selectedRegionSamplesRef = useRef<unknown[]>([]);
  const selectedTargetIdRef = useRef<string | null>(selectedTargetId);
  const camClearanceMetersRef = useRef<number>(DEFAULT_CAMERA_HEIGHT_METERS);
  const zoomHoldTimerRef = useRef<number | null>(null);
  const zoomHoldRafRef = useRef<number | null>(null);

  const pinEntitiesRef = useRef<Map<string, CesiumEntity>>(new Map());
  const spacecraftEntitiesRef = useRef<Map<string, CesiumEntity>>(new Map());
  const roverEntitiesRef = useRef<Map<string, CesiumEntity>>(new Map());
  const attachTargetModelRef = useRef<((target: MarsTarget) => void) | null>(null);
  const orbitRingEntitiesRef = useRef<Map<string, CesiumEntity>>(new Map());
  const orbitWakeEntitiesRef = useRef<Map<string, CesiumEntity>>(new Map());
  const simBoostMsRef = useRef<number>(0);

  // Measure tool refs
  const measureStateRef = useRef<{
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    pointA: {
      cartesian: any;
      carto: any;
      latDeg: number;
      lonDeg: number;
      elevMeters: number;
      visualSample?: { latDeg: number; lonDeg: number; elev0: number; elev4: number; elev11: number };
    } | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    pointB: {
      cartesian: any;
      carto: any;
      latDeg: number;
      lonDeg: number;
      elevMeters: number;
      visualSample?: { latDeg: number; lonDeg: number; elev0: number; elev4: number; elev11: number };
    } | null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    hoverCartesian: any | null;
    previewVisualSamples: Array<{
      latDeg: number;
      lonDeg: number;
      elev0: number;
      elev4: number;
      elev11: number;
    }>;
    previewSpanMeters: number;
    lockedVisualSamples: Array<{
      latDeg: number;
      lonDeg: number;
      elev0: number;
      elev4: number;
      elev11: number;
    }>;
    lockedSpanMeters: number;
    pointAEntity: CesiumEntity | null;
    pointBEntity: CesiumEntity | null;
    previewLineEntity: CesiumEntity | null;
    lockedLineEntity: CesiumEntity | null;
  }>({
    pointA: null,
    pointB: null,
    hoverCartesian: null,
    previewVisualSamples: [],
    previewSpanMeters: 0,
    lockedVisualSamples: [],
    lockedSpanMeters: 0,
    pointAEntity: null,
    pointBEntity: null,
    previewLineEntity: null,
    lockedLineEntity: null,
  });

  // Survival Route Pathfinder refs
  const routeStateRef = useRef<{
    start: RouteEndpoint | null;
    destination: RouteEndpoint | null;
    result: SurvivalRouteResult | null;
    hasResult: boolean;
    directSamples: Array<{ latDeg: number; lonDeg: number; elevationMeters: number }>;
    optimalSamples: Array<{ latDeg: number; lonDeg: number; elevationMeters: number }>;
    pulseRings: Array<{
      entity: CesiumEntity;
      samples: Array<{ latDeg: number; lonDeg: number; elevationMeters: number }>;
    }>;
    startEntity: CesiumEntity | null;
    destEntity: CesiumEntity | null;
    optimalLineEntity: CesiumEntity | null;
    directLineEntity: CesiumEntity | null;
    pulseRingEntities: CesiumEntity[];
  }>({
    start: null,
    destination: null,
    result: null,
    hasResult: false,
    directSamples: [],
    optimalSamples: [],
    pulseRings: [],
    startEntity: null,
    destEntity: null,
    optimalLineEntity: null,
    directLineEntity: null,
    pulseRingEntities: [],
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const customPinEntitiesRef = useRef<Map<string, { entity: CesiumEntity; horizonPos: any }>>(
    new Map()
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const createSurfacePositionFnRef = useRef<
    ((latDeg: number, lonDeg: number, elevMeters: number, offsetMeters?: number) => any) | null
  >(null);

  // Pencil Freehand Site Habitability Selection refs
  const sitePolyStateRef = useRef<{
    isDrawing: boolean;
    vertices: Array<{ latDeg: number; lonDeg: number; elevMeters: number; pickedElevMeters?: number }>;
    lastScreenPos: { x: number; y: number } | null;
    ringSamples: Array<{
      latDeg: number;
      lonDeg: number;
      elev0: number;
      elev4: number;
      elev11: number;
      pickedElevMeters?: number;
    }>;
    ringSpanMeters: number;
    builtDetailLevel: number | null;
    fillPrimitive: unknown | null;
    fillDepthFailPrimitive: unknown | null;
    fillSampleCartesians: unknown[];
    startDotEntity: CesiumEntity | null;
    outlineEntity: CesiumEntity | null;
  }>({
    isDrawing: false,
    vertices: [],
    lastScreenPos: null,
    ringSamples: [],
    ringSpanMeters: 0,
    builtDetailLevel: null,
    fillPrimitive: null,
    fillDepthFailPrimitive: null,
    fillSampleCartesians: [],
    startDotEntity: null,
    outlineEntity: null,
  });

  const mapStyleRef = useRef<MapStyleMode>(mapStyle);
  const baseImageryRef = useRef<BaseImageryId>(baseImagery);
  const colorModeRef = useRef<OpticalColorMode>(colorMode);
  const overlaysRef = useRef<WorkspaceOverlays>(overlays);
  const verticalExaggerationRef = useRef<VerticalExaggeration>(verticalExaggeration);
  const sunAzimuthDegRef = useRef<number | null>(sunAzimuthDeg);
  const compareModeRef = useRef<CompareLayerMode>(compareMode);
  const compareSplitRef = useRef<number>(compareSplit);
  const initialCameraPoseRef = useRef<CameraPose | undefined>(initialCameraPose);
  const telemetryModeRef = useRef<TelemetryMode>(telemetryMode);
  const weatherEnabledRef = useRef<boolean>(weatherEnabled);
  const measureModeRef = useRef<boolean>(measureMode);
  const routeModeRef = useRef<boolean>(routeMode);
  const dropPinModeRef = useRef<boolean>(dropPinMode);
  const siteAnalysisModeRef = useRef<boolean>(siteAnalysisMode);
  const customPinsRef = useRef<MarsTarget[]>(customPins);
  const sunShadowEnabledRef = useRef<boolean>(sunShadowEnabled);
  const gridEnabledRef = useRef<boolean>(gridEnabled);
  const showSatellitesRef = useRef<boolean>(showSatellites);
  const showRoversRef = useRef<boolean>(showRovers);
  const liveRoversRef = useRef<Record<string, RoverTelemetryFix>>(liveRovers);
  const liveOrbiterElementsRef = useRef<Record<string, LiveOrbiterElements>>(liveOrbiterElements);
  const onSelectTargetRef = useRef(onSelectTarget);
  const onHeadingChangeRef = useRef(onHeadingChange);
  const onLiveSatellitesUpdateRef = useRef(onLiveSatellitesUpdate);
  const onCursorTelemetryChangeRef = useRef(onCursorTelemetryChange);
  const onCameraTelemetryChangeRef = useRef(onCameraTelemetryChange);
  const onMeasureHasPointAChangeRef = useRef(onMeasureHasPointAChange);
  const onMeasureLivePreviewChangeRef = useRef(onMeasureLivePreviewChange);
  const onMeasureResultChangeRef = useRef(onMeasureResultChange);
  const onRouteStartChangeRef = useRef(onRouteStartChange);
  const onRouteResultChangeRef = useRef(onRouteResultChange);
  const onDropPinPointRef = useRef(onDropPinPoint);
  const onSiteDrawingChangeRef = useRef(onSiteDrawingChange);
  const onSiteDrawLivePreviewChangeRef = useRef(onSiteDrawLivePreviewChange);
  const onSitePolygonCompleteRef = useRef(onSitePolygonComplete);
  const onRenderProgressChangeRef = useRef(onRenderProgressChange);
  const trackImageryProviderRequestsRef = useRef<((provider: unknown) => void) | null>(null);

  const [webglError, setWebglError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState<boolean>(false);
  const loadingStartedAtRef = useRef<number>(performance.now());

  mapStyleRef.current = mapStyle;
  baseImageryRef.current = baseImagery;
  colorModeRef.current = colorMode;
  overlaysRef.current = overlays;
  verticalExaggerationRef.current = verticalExaggeration;
  sunAzimuthDegRef.current = sunAzimuthDeg;
  compareModeRef.current = compareMode;
  compareSplitRef.current = compareSplit;
  telemetryModeRef.current = telemetryMode;
  weatherEnabledRef.current = weatherEnabled;
  measureModeRef.current = measureMode;
  routeModeRef.current = routeMode;
  dropPinModeRef.current = dropPinMode;
  siteAnalysisModeRef.current = siteAnalysisMode;
  customPinsRef.current = customPins;
  sunShadowEnabledRef.current = sunShadowEnabled;
  gridEnabledRef.current = gridEnabled;
  showSatellitesRef.current = showSatellites;
  showRoversRef.current = showRovers;
  liveRoversRef.current = liveRovers;
  liveOrbiterElementsRef.current = liveOrbiterElements;
  selectedTargetIdRef.current = selectedTargetId;
  onSelectTargetRef.current = onSelectTarget;
  onHeadingChangeRef.current = onHeadingChange;
  onLiveSatellitesUpdateRef.current = onLiveSatellitesUpdate;
  onCursorTelemetryChangeRef.current = onCursorTelemetryChange;
  onCameraTelemetryChangeRef.current = onCameraTelemetryChange;
  onMeasureHasPointAChangeRef.current = onMeasureHasPointAChange;
  onMeasureLivePreviewChangeRef.current = onMeasureLivePreviewChange;
  onMeasureResultChangeRef.current = onMeasureResultChange;
  onRouteStartChangeRef.current = onRouteStartChange;
  onRouteResultChangeRef.current = onRouteResultChange;
  onDropPinPointRef.current = onDropPinPoint;
  onSiteDrawingChangeRef.current = onSiteDrawingChange;
  onSiteDrawLivePreviewChangeRef.current = onSiteDrawLivePreviewChange;
  onSitePolygonCompleteRef.current = onSitePolygonComplete;
  onRenderProgressChangeRef.current = onRenderProgressChange;

  const getEffectiveEpochMs = () => Date.now() + simBoostMsRef.current;

  const getRoverCoords = (target: MarsTarget) => {
    const fix = liveRoversRef.current[target.id];
    if (fix) {
      return {
        latitude: fix.latitude,
        longitude: fix.longitude,
        elevationMeters: fix.elevationMeters,
      };
    }
    return {
      latitude: target.latitude,
      longitude: target.longitude,
      elevationMeters: sampleBestElevationMeters(target.latitude, target.longitude),
    };
  };

  const flyToPoseInternal = (pose: CameraPose) => {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    const marsEllipsoid = marsEllipsoidRef.current;
    if (!viewer || viewer.isDestroyed() || !Cesium || !marsEllipsoid) return;

    cancelCameraOrientationAnimation();
    viewer.trackedEntity = undefined;
    viewer.camera.cancelFlight();

    const clampedAlt = Math.max(MIN_CAMERA_HEIGHT_METERS, Math.min(MAX_CAMERA_HEIGHT_METERS, pose.altMeters));
    const groundElev = sampleBestElevationMeters(pose.latDeg, pose.lonDeg) * viewer.scene.verticalExaggeration;
    const targetCartesian = Cesium.Cartesian3.fromDegrees(
      pose.lonDeg,
      pose.latDeg,
      groundElev,
      marsEllipsoid
    );
    const tiltClamped = Math.max(0, Math.min(80, pose.tiltDeg));
    const headingRad = Cesium.Math.toRadians(pose.headingDeg);
    const pitchRad = Cesium.Math.toRadians(tiltClamped - 90);
    const rangeMeters = Math.max(MIN_CAMERA_HEIGHT_METERS, clampedAlt);

    const hpr = new Cesium.HeadingPitchRange(headingRad, pitchRad, rangeMeters);
    const offsetMatrix = Cesium.Transforms.eastNorthUpToFixedFrame(targetCartesian, marsEllipsoid);
    const lookQuat = Cesium.Quaternion.fromHeadingPitchRange(hpr);
    const rotMat = Cesium.Matrix3.fromQuaternion(lookQuat);
    const localPos = Cesium.Matrix3.getColumn(rotMat, 0, new Cesium.Cartesian3());
    Cesium.Cartesian3.multiplyByScalar(localPos, -rangeMeters, localPos);
    const destWC = Cesium.Matrix4.multiplyByPoint(offsetMatrix, localPos, new Cesium.Cartesian3());

    // Fallback simpler flyTo using offset camera lat/lon if tilt is near nadir, else set target via lookAhead
    const lookAheadMeters = clampedAlt * Math.tan(Cesium.Math.toRadians(tiltClamped));
    const bearingRad = Cesium.Math.toRadians(pose.headingDeg);
    const metersPerDegLat = (Math.PI * MARS_CONSTANTS.EQUATORIAL_RADIUS) / 180;
    const cosLat = Math.max(0.2, Math.cos(Cesium.Math.toRadians(pose.latDeg)));
    const camLat = Math.max(
      -88.5,
      Math.min(88.5, pose.latDeg - (lookAheadMeters * Math.cos(bearingRad)) / metersPerDegLat)
    );
    const camLon = pose.lonDeg - (lookAheadMeters * Math.sin(bearingRad)) / (metersPerDegLat * cosLat);
    const camGround = sampleBestElevationMeters(camLat, camLon) * viewer.scene.verticalExaggeration;
    void destWC;

    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(
        camLon,
        camLat,
        camGround + clampedAlt * Math.cos(Cesium.Math.toRadians(tiltClamped * 0.4)),
        marsEllipsoid
      ),
      orientation: {
        heading: headingRad,
        pitch: pitchRad,
        roll: 0,
      },
      duration: 2.0,
      endTransform: Cesium.Matrix4.IDENTITY,
    });
  };

  const getCameraPoseInternal = (): CameraPose | null => {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    const marsEllipsoid = marsEllipsoidRef.current;
    if (!viewer || viewer.isDestroyed() || !Cesium || !marsEllipsoid) return null;

    const canvas = viewer.scene.canvas;
    const center = new Cesium.Cartesian2(canvas.clientWidth * 0.5, canvas.clientHeight * 0.5);
    const ray = viewer.camera.getPickRay(center);
    const hit = ray
      ? viewer.scene.globe.pick(ray, viewer.scene) ?? viewer.camera.pickEllipsoid(center, marsEllipsoid)
      : viewer.camera.pickEllipsoid(center, marsEllipsoid);
    const targetCarto = hit
      ? marsEllipsoid.cartesianToCartographic(hit)
      : marsEllipsoid.cartesianToCartographic(viewer.camera.positionWC);
    const camCarto = marsEllipsoid.cartesianToCartographic(viewer.camera.positionWC);
    if (!targetCarto || !camCarto) return null;

    const latDeg = Cesium.Math.toDegrees(targetCarto.latitude);
    const lonDeg = Cesium.Math.toDegrees(targetCarto.longitude);
    const groundElev = sampleBestElevationMeters(latDeg, lonDeg) * viewer.scene.verticalExaggeration;
    const altMeters = Math.max(MIN_CAMERA_HEIGHT_METERS, camCarto.height - groundElev);
    const headingDeg = ((Cesium.Math.toDegrees(viewer.camera.heading) % 360) + 360) % 360;
    const tiltDeg = Math.max(0, Math.min(80, 90 + Cesium.Math.toDegrees(viewer.camera.pitch)));

    return { latDeg, lonDeg, altMeters, headingDeg, tiltDeg };
  };

  const cancelCameraOrientationAnimation = () => {
    if (cameraAnimationFrameRef.current !== null) {
      cancelAnimationFrame(cameraAnimationFrameRef.current);
      cameraAnimationFrameRef.current = null;
    }
  };

  const zoomToLocationInternal = (lat: number, lon: number, alt = 15000) => {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    const marsEllipsoid = marsEllipsoidRef.current;
    if (!viewer || viewer.isDestroyed() || !Cesium || !marsEllipsoid) return;

    cancelCameraOrientationAnimation();
    viewer.trackedEntity = undefined;
    viewer.camera.cancelFlight();

    const clampedAlt = Math.max(MIN_CAMERA_HEIGHT_METERS, alt);
    const lookAheadMeters = clampedAlt / Math.tan(Cesium.Math.toRadians(65));
    const metersPerDegLat = (Math.PI * MARS_CONSTANTS.EQUATORIAL_RADIUS) / 180;
    const latOffset = lookAheadMeters / metersPerDegLat;
    const cameraLat = Math.max(-88.5, lat - latOffset);
    const terrainHeight =
      sampleElevationAt(lon, cameraLat) * viewer.scene.verticalExaggeration;

    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(
        lon,
        cameraLat,
        terrainHeight + clampedAlt,
        marsEllipsoid
      ),
      orientation: {
        heading: 0,
        pitch: Cesium.Math.toRadians(-65),
        roll: 0,
      },
      duration: 2.0,
      endTransform: Cesium.Matrix4.IDENTITY,
    });
  };

  const zoomToTargetInternal = (target: MarsTarget) => {
    attachTargetModelRef.current?.(target);
    if (target.category === 'satellite' && target.orbit) {
      const viewer = viewerRef.current;
      const Cesium = window.Cesium;
      if (!viewer || viewer.isDestroyed() || !Cesium) return;

      cancelCameraOrientationAnimation();
      viewer.trackedEntity = undefined;
      viewer.camera.cancelFlight();

      // Aim slightly ahead at 1x speed so the 2s camera flight meets the orbiter cleanly
      const targetEpochMs =
        getEffectiveEpochMs() + (telemetryModeRef.current === 'realtime' ? 1800 : 0);
      const liveElem = liveOrbiterElementsRef.current[target.id];
      const satNow = computeSatelliteCartesian(target, targetEpochMs, liveElem);
      const satNext = computeSatelliteCartesian(target, targetEpochMs + 1000, liveElem);

      const satPos = new Cesium.Cartesian3(satNow.x, satNow.y, satNow.z);
      const nextPos = new Cesium.Cartesian3(satNext.x, satNext.y, satNext.z);

      const velDir = Cesium.Cartesian3.normalize(
        Cesium.Cartesian3.subtract(nextPos, satPos, new Cesium.Cartesian3()),
        new Cesium.Cartesian3()
      );
      const radialUp = Cesium.Cartesian3.normalize(satPos, new Cesium.Cartesian3());

      // 25,000 m behind (-0.92 * velDir) and slightly above (+0.39 * radialUp) facing Mars horizon
      const offsetDir = Cesium.Cartesian3.normalize(
        Cesium.Cartesian3.add(
          Cesium.Cartesian3.multiplyByScalar(velDir, -0.92, new Cesium.Cartesian3()),
          Cesium.Cartesian3.multiplyByScalar(radialUp, 0.39, new Cesium.Cartesian3()),
          new Cesium.Cartesian3()
        ),
        new Cesium.Cartesian3()
      );
      const camDest = Cesium.Cartesian3.add(
        satPos,
        Cesium.Cartesian3.multiplyByScalar(offsetDir, 25000, new Cesium.Cartesian3()),
        new Cesium.Cartesian3()
      );

      const lookDir = Cesium.Cartesian3.normalize(
        Cesium.Cartesian3.subtract(satPos, camDest, new Cesium.Cartesian3()),
        new Cesium.Cartesian3()
      );
      const camRight = Cesium.Cartesian3.normalize(
        Cesium.Cartesian3.cross(lookDir, radialUp, new Cesium.Cartesian3()),
        new Cesium.Cartesian3()
      );
      const camUp = Cesium.Cartesian3.normalize(
        Cesium.Cartesian3.cross(camRight, lookDir, new Cesium.Cartesian3()),
        new Cesium.Cartesian3()
      );

      viewer.camera.flyTo({
        destination: camDest,
        orientation: {
          direction: lookDir,
          up: camUp,
        },
        duration: 2.0,
        endTransform: Cesium.Matrix4.IDENTITY,
      });
      return;
    }
    if (target.category === 'rover') {
      const coords = getRoverCoords(target);
      // Fly smoothly below 35 km (slant range ~11 km) to reveal the 3D rover directly on the crater floor
      zoomToLocationInternal(coords.latitude, coords.longitude, 11000);
      return;
    }
    const areaInfo = getLocationAreaInfo(target);
    const adaptiveAlt = areaInfo
      ? Math.max(
          MIN_CAMERA_HEIGHT_METERS,
          Math.min(2_200_000, Math.round(areaInfo.radiusKm * 1800))
        )
      : 15000;
    zoomToLocationInternal(target.latitude, target.longitude, adaptiveAlt);
  };

  const resetGlobeInternal = () => {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    const marsEllipsoid = marsEllipsoidRef.current;
    if (!viewer || viewer.isDestroyed() || !Cesium || !marsEllipsoid) return;

    cancelCameraOrientationAnimation();
    viewer.trackedEntity = undefined;
    viewer.camera.cancelFlight();

    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(65.0, 12.0, DEFAULT_CAMERA_HEIGHT_METERS, marsEllipsoid),
      orientation: {
        heading: 0,
        pitch: Cesium.Math.toRadians(-90),
        roll: 0,
      },
      duration: 1.6,
      endTransform: Cesium.Matrix4.IDENTITY,
    });
  };

  const setCameraOrientationInternal = (
    headingRad: number,
    tiltDeg: number,
    duration = 360
  ) => {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    const marsEllipsoid = marsEllipsoidRef.current;
    if (!viewer || viewer.isDestroyed() || !Cesium || !marsEllipsoid) return;

    const canvas = viewer.scene.canvas;
    const center = new Cesium.Cartesian2(canvas.clientWidth / 2, canvas.clientHeight / 2);
    const centerRay = viewer.camera.getPickRay(center);
    const centerPoint = centerRay
      ? viewer.scene.globe.pick(centerRay, viewer.scene) ??
        viewer.camera.pickEllipsoid(center, marsEllipsoid)
      : viewer.camera.pickEllipsoid(center, marsEllipsoid);
    const fallbackSurface = marsEllipsoid.scaleToGeodeticSurface(viewer.camera.positionWC);
    const pickedPoint = centerPoint ?? fallbackSurface;
    const cartographic = pickedPoint
      ? marsEllipsoid.cartesianToCartographic(pickedPoint)
      : undefined;
    if (!cartographic) return;

    const latitude = Cesium.Math.toDegrees(cartographic.latitude);
    const longitude = Cesium.Math.toDegrees(cartographic.longitude);
    const terrainHeight =
      sampleElevationAt(longitude, latitude) * viewer.scene.verticalExaggeration;
    const target = Cesium.Cartesian3.fromDegrees(
      longitude,
      latitude,
      terrainHeight,
      marsEllipsoid
    );
    const range = Math.max(
      MIN_CAMERA_HEIGHT_METERS,
      Math.min(MAX_CAMERA_HEIGHT_METERS, Cesium.Cartesian3.distance(viewer.camera.positionWC, target))
    );
    const currentHeading = viewer.camera.heading;
    const targetHeading = ((headingRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const headingDelta = ((targetHeading - currentHeading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const currentTilt = Math.max(
      0,
      Math.min(80, 90 + Cesium.Math.toDegrees(viewer.camera.pitch))
    );
    const clampedTilt = Math.max(0, Math.min(80, tiltDeg));
    const startedAt = performance.now();

    cancelCameraOrientationAnimation();
    viewer.camera.cancelFlight();

    if (duration <= 0) {
      (viewer.camera as any).lookAt(
        target,
        new Cesium.HeadingPitchRange(headingRad, Cesium.Math.toRadians(clampedTilt - 90), range)
      );
      (viewer.camera as any).lookAtTransform(Cesium.Matrix4.IDENTITY);
      onHeadingChangeRef.current(viewer.camera.heading);
      onCameraTelemetryChangeRef.current({
        altitudeAboveEllipsoidMeters: Math.max(
          0,
          marsEllipsoid.cartesianToCartographic(viewer.camera.positionWC)?.height ??
          DEFAULT_CAMERA_HEIGHT_METERS
        ),
        metersPerPixel: 0,
        tiltDeg: clampedTilt,
      });
      return;
    }

    const animate = (now: number) => {
      if (viewer.isDestroyed()) return;
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = progress * progress * (3 - 2 * progress);
      const heading = currentHeading + headingDelta * eased;
      const tilt = currentTilt + (clampedTilt - currentTilt) * eased;
      (viewer.camera as any).lookAt(
        target,
        new Cesium.HeadingPitchRange(heading, Cesium.Math.toRadians(tilt - 90), range)
      );

      if (progress < 1) {
        cameraAnimationFrameRef.current = requestAnimationFrame(animate);
      } else {
        (viewer.camera as any).lookAtTransform(Cesium.Matrix4.IDENTITY);
        cameraAnimationFrameRef.current = null;
      }
    };
    cameraAnimationFrameRef.current = requestAnimationFrame(animate);
  };

  const setCameraTiltInternal = (tiltDeg: number) => {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    if (!viewer || viewer.isDestroyed() || !Cesium) return;
    setCameraOrientationInternal(viewer.camera.heading, tiltDeg, 0);
  };

  const setCameraHeadingInternal = (headingDeg: number) => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    const currentTilt = Math.max(0, Math.min(80, 90 + (viewer.camera.pitch * 180) / Math.PI));
    setCameraOrientationInternal((headingDeg * Math.PI) / 180, currentTilt, 0);
  };

  const toggle3DViewInternal = () => {
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    const currentTilt = Math.max(
      0,
      Math.min(80, 90 + (viewer.camera.pitch * 180) / Math.PI)
    );
    setCameraOrientationInternal(
      viewer.camera.heading,
      currentTilt < 2 ? 60 : 0,
      800
    );
  };

  const resetNorthInternal = () => {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    if (!viewer || viewer.isDestroyed() || !Cesium) return;

    viewer.trackedEntity = undefined;
    cancelCameraOrientationAnimation();
    viewer.camera.cancelFlight();

    viewer.camera.flyTo({
      destination: viewer.camera.positionWC,
      orientation: {
        heading: 0,
        pitch: Cesium.Math.toRadians(-90),
        roll: 0,
      },
      duration: 0.75,
      endTransform: Cesium.Matrix4.IDENTITY,
    });
  };

  const stopContinuousZoomInternal = () => {
    if (zoomHoldTimerRef.current !== null) {
      window.clearTimeout(zoomHoldTimerRef.current);
      zoomHoldTimerRef.current = null;
    }
    if (zoomHoldRafRef.current !== null) {
      cancelAnimationFrame(zoomHoldRafRef.current);
      zoomHoldRafRef.current = null;
    }
  };

  const startContinuousZoomInternal = (direction: 1 | -1) => {
    stopContinuousZoomInternal();
    const viewer = viewerRef.current;
    const marsEllipsoid = marsEllipsoidRef.current;
    if (!viewer || viewer.isDestroyed() || !marsEllipsoid) return;

    // Require press-and-hold (>140ms) so single clicks on + / - have zero effect
    zoomHoldTimerRef.current = window.setTimeout(() => {
      zoomHoldTimerRef.current = null;
      if (viewer.isDestroyed()) return;

      cancelCameraOrientationAnimation();
      viewer.trackedEntity = undefined;
      viewer.camera.cancelFlight();

      let lastTs = performance.now();
      const stepFrame = (now: number) => {
        if (viewer.isDestroyed()) {
          zoomHoldRafRef.current = null;
          return;
        }
        const dtSec = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
        lastTs = now;

        const carto = marsEllipsoid.cartesianToCartographic(viewer.camera.positionWC);
        const Cesium = window.Cesium;
        let terrainElev = 0;
        let raySlantDist: number | null = null;
        if (carto && Cesium) {
          terrainElev =
            sampleElevationAt(
              Cesium.Math.toDegrees(carto.longitude),
              Cesium.Math.toDegrees(carto.latitude)
            ) * viewer.scene.verticalExaggeration;
          if (direction > 0 && carto.height < 45_000) {
            const c = viewer.scene.canvas;
            const ray = viewer.camera.getPickRay(
              new Cesium.Cartesian2(c.clientWidth * 0.5, c.clientHeight * 0.5)
            );
            const hit = ray ? viewer.scene.globe.pick(ray, viewer.scene) : undefined;
            if (hit) {
              raySlantDist = Cesium.Cartesian3.distance(viewer.camera.positionWC, hit);
            }
          }
        }
        const rawHeight = carto ? carto.height : 10000;
        const clearanceM = Math.max(MIN_CAMERA_HEIGHT_METERS, rawHeight - terrainElev);
        const speedFactorPerSec = 0.85 * CAMERA_INPUT_SENSITIVITY_MULTIPLIER * ZOOM_SPEED_MULTIPLIER;
        const rawDelta = Math.max(
          0.9 * ZOOM_SPEED_MULTIPLIER,
          clearanceM * speedFactorPerSec * dtSec
        );

        if (direction > 0) {
          const verticalMargin = Math.max(0, clearanceM - MIN_CAMERA_HEIGHT_METERS);
          const forwardMargin =
            raySlantDist !== null
              ? Math.min(verticalMargin, Math.max(0, raySlantDist - MIN_CAMERA_HEIGHT_METERS))
              : verticalMargin;
          const moveStep = Math.min(forwardMargin, rawDelta);
          if (moveStep > 0) viewer.camera.moveForward(moveStep);
        } else {
          const moveStep = Math.min(
            Math.max(0, MAX_CAMERA_HEIGHT_METERS - Math.max(0, rawHeight)),
            rawDelta
          );
          if (moveStep > 0) viewer.camera.moveBackward(moveStep);
        }

        zoomHoldRafRef.current = requestAnimationFrame(stepFrame);
      };

      zoomHoldRafRef.current = requestAnimationFrame(stepFrame);
    }, 140);
  };

  const wheelZoomInternal = (deltaY: number) => {
    const viewer = viewerRef.current;
    const marsEllipsoid = marsEllipsoidRef.current;
    const Cesium = window.Cesium;
    if (!viewer || viewer.isDestroyed() || !marsEllipsoid || !Cesium || deltaY === 0) return;

    cancelCameraOrientationAnimation();
    viewer.trackedEntity = undefined;
    viewer.camera.cancelFlight();

    const carto = marsEllipsoid.cartesianToCartographic(viewer.camera.positionWC);
    const terrainElev = carto
      ? sampleElevationAt(
          Cesium.Math.toDegrees(carto.longitude),
          Cesium.Math.toDegrees(carto.latitude)
        ) * viewer.scene.verticalExaggeration
      : 0;
    const rawHeight = carto ? carto.height : 10000;
    const clearanceM = Math.max(MIN_CAMERA_HEIGHT_METERS, rawHeight - terrainElev);
    let raySlantDist: number | null = null;
    if (deltaY < 0 && rawHeight < 45_000) {
      const c = viewer.scene.canvas;
      const ray = viewer.camera.getPickRay(
        new Cesium.Cartesian2(c.clientWidth * 0.5, c.clientHeight * 0.5)
      );
      const hit = ray ? viewer.scene.globe.pick(ray, viewer.scene) : undefined;
      if (hit) {
        raySlantDist = Cesium.Cartesian3.distance(viewer.camera.positionWC, hit);
      }
    }
    const step = Math.max(
      0.75 * ZOOM_SPEED_MULTIPLIER,
      clearanceM * 0.06 * CAMERA_INPUT_SENSITIVITY_MULTIPLIER * ZOOM_SPEED_MULTIPLIER
    );
    if (deltaY < 0) {
      const verticalMargin = Math.max(0, clearanceM - MIN_CAMERA_HEIGHT_METERS);
      const forwardMargin =
        raySlantDist !== null
          ? Math.min(verticalMargin, Math.max(0, raySlantDist - MIN_CAMERA_HEIGHT_METERS))
          : verticalMargin;
      const moveStep = Math.min(forwardMargin, step);
      if (moveStep > 0) viewer.camera.moveForward(moveStep);
    } else {
      const moveStep = Math.min(
        Math.max(0, MAX_CAMERA_HEIGHT_METERS - Math.max(0, rawHeight)),
        step
      );
      if (moveStep > 0) viewer.camera.moveBackward(moveStep);
    }
  };

  const clearMeasurementInternal = () => {
    const ms = measureStateRef.current;
    ms.pointA = null;
    ms.pointB = null;
    ms.hoverCartesian = null;
    ms.previewVisualSamples = [];
    ms.previewSpanMeters = 0;
    ms.lockedVisualSamples = [];
    ms.lockedSpanMeters = 0;
    if (ms.pointAEntity) ms.pointAEntity.show = false;
    if (ms.pointBEntity) ms.pointBEntity.show = false;
    if (ms.previewLineEntity) ms.previewLineEntity.show = false;
    if (ms.lockedLineEntity) ms.lockedLineEntity.show = false;
    onMeasureHasPointAChangeRef.current(false);
    onMeasureLivePreviewChangeRef.current(null);
    onMeasureResultChangeRef.current(null);
  };

  const clearSurvivalRouteInternal = () => {
    const viewer = viewerRef.current;
    const rs = routeStateRef.current;
    rs.start = null;
    rs.destination = null;
    rs.result = null;
    rs.hasResult = false;
    rs.directSamples = [];
    rs.optimalSamples = [];
    rs.pulseRings = [];
    if (rs.startEntity) rs.startEntity.show = false;
    if (rs.destEntity) rs.destEntity.show = false;
    if (rs.optimalLineEntity) rs.optimalLineEntity.show = false;
    if (rs.directLineEntity) rs.directLineEntity.show = false;
    if (viewer && !viewer.isDestroyed()) {
      for (const ring of rs.pulseRingEntities) {
        viewer.entities.remove(ring);
      }
    }
    rs.pulseRingEntities = [];
    onRouteStartChangeRef.current(null);
    onRouteResultChangeRef.current(null);
  };

  const clearSiteSelectionInternal = () => {
    const viewer = viewerRef.current;
    const sr = sitePolyStateRef.current;
    sr.isDrawing = false;
    sr.vertices = [];
    sr.lastScreenPos = null;
    sr.ringSamples = [];
    sr.ringSpanMeters = 0;
    sr.builtDetailLevel = null;
    sr.fillSampleCartesians = [];
    if (sr.fillPrimitive && viewer && !viewer.isDestroyed()) {
      viewer.scene.primitives.remove(sr.fillPrimitive);
    }
    if (sr.fillDepthFailPrimitive && viewer && !viewer.isDestroyed()) {
      viewer.scene.primitives.remove(sr.fillDepthFailPrimitive);
    }
    sr.fillPrimitive = null;
    sr.fillDepthFailPrimitive = null;
    if (sr.startDotEntity) sr.startDotEntity.show = false;
    if (sr.outlineEntity) sr.outlineEntity.show = false;
    onSiteDrawingChangeRef.current(false);
    onSiteDrawLivePreviewChangeRef.current(null);
  };

  useImperativeHandle(ref, () => ({
    zoomToLocation: zoomToLocationInternal,
    zoomToTarget: zoomToTargetInternal,
    flyToPose: flyToPoseInternal,
    getCameraPose: getCameraPoseInternal,
    startZoomIn: () => startContinuousZoomInternal(1),
    startZoomOut: () => startContinuousZoomInternal(-1),
    stopZoom: stopContinuousZoomInternal,
    wheelZoom: wheelZoomInternal,
    toggle3DView: toggle3DViewInternal,
    setCameraTilt: setCameraTiltInternal,
    setCameraHeading: setCameraHeadingInternal,
    resetNorth: resetNorthInternal,
    resetGlobe: resetGlobeInternal,
    clearMeasurement: clearMeasurementInternal,
    clearSurvivalRoute: clearSurvivalRouteInternal,
    clearSiteSelection: clearSiteSelectionInternal,
  }));

  useEffect(() => {
    const container = containerRef.current;
    const Cesium = window.Cesium;
    if (!container) return;

    if (!Cesium) {
      setWebglError('CesiumJS failed to load from CDN. Please verify network connectivity.');
      return;
    }

    // Custom Mars Ellipsoid (3396190m eq, 3376200m pol)
    const marsEllipsoid = new Cesium.Ellipsoid(
      MARS_CONSTANTS.EQUATORIAL_RADIUS,
      MARS_CONSTANTS.EQUATORIAL_RADIUS,
      MARS_CONSTANTS.POLAR_RADIUS
    );
    marsEllipsoidRef.current = marsEllipsoid;

    try {
      Cesium.Ellipsoid.WGS84 = marsEllipsoid;
    } catch {
      // Safe guard if WGS84 property is frozen
    }
    try {
      if ('default' in Cesium.Ellipsoid) {
        Cesium.Ellipsoid.default = marsEllipsoid;
      }
    } catch {
      // Safe guard if default property is frozen
    }

    const marsTilingScheme = new Cesium.GeographicTilingScheme({
      ellipsoid: marsEllipsoid,
    });
    marsTilingSchemeRef.current = marsTilingScheme;

    let molaRasterSettled = false;
    let molaRasterFailed = false;
    const molaRasterPromise = loadMolaMegdrRaster()
      .then((raster) => {
        molaRasterSettled = true;
        return raster;
      })
      .catch((error: unknown) => {
        molaRasterSettled = true;
        molaRasterFailed = true;
        setWebglError(
          error instanceof Error
            ? `NASA MOLA elevation data failed to load: ${error.message}`
            : 'NASA MOLA elevation data failed to load.'
        );
      });

    const MOLA_TILE_SIZE = 65;
    const MOLA_MAX_LEVEL = 12;
    const MOLA_SKIRT_HEIGHT_METERS = 900;
    const molaErrorEvent = new Cesium.Event();
    const molaCredit = new Cesium.Credit('NASA PDS · Mars Global Surveyor MOLA MEGDR');
    let pendingTerrainTiles = 0;
    let settledTerrainTiles = 0;
    let pendingTrackedImages = 0;
    let bufferBurstReqTotal = 0;
    let bufferBurstReqDone = 0;
    let bufferBurstPeakQueue = 0;
    let bufferIsActive = false;
    let bufferLastPct = -1;
    let bufferLastEmitAt = 0;
    let bufferHideTimerId: number | null = null;

    const cancelBufferHideTimer = () => {
      if (bufferHideTimerId !== null) {
        window.clearTimeout(bufferHideTimerId);
        bufferHideTimerId = null;
      }
    };

    const beginBufferRequest = () => {
      cancelBufferHideTimer();
      bufferBurstReqTotal += 1;
    };

    const finishBufferRequest = () => {
      bufferBurstReqDone = Math.min(bufferBurstReqTotal, bufferBurstReqDone + 1);
    };

    const trackImageryProviderRequests = (provider: unknown) => {
      const p = provider as {
        requestImage?: (
          col: number,
          row: number,
          level: number,
          request?: unknown
        ) => Promise<unknown> | undefined;
      };
      const rawReq = p.requestImage?.bind(provider);
      if (!rawReq) return;
      p.requestImage = (col: number, row: number, level: number, request?: unknown) => {
        const res = rawReq(col, row, level, request);
        if (res && typeof res.then === 'function') {
          pendingTrackedImages += 1;
          beginBufferRequest();
          return res.then(
            (val: unknown) => {
              pendingTrackedImages = Math.max(0, pendingTrackedImages - 1);
              finishBufferRequest();
              return val;
            },
            (err: unknown) => {
              pendingTrackedImages = Math.max(0, pendingTrackedImages - 1);
              finishBufferRequest();
              throw err;
            }
          );
        }
        return res;
      };
    };
    trackImageryProviderRequestsRef.current = trackImageryProviderRequests;

    const marsTerrainProvider = createMarsHybridTerrainProvider({
      Cesium,
      marsTilingScheme,
      molaRasterPromise,
      isMolaFailed: () => molaRasterFailed,
      onTileStart: () => {
        pendingTerrainTiles += 1;
        beginBufferRequest();
      },
      onTileEnd: () => {
        pendingTerrainTiles = Math.max(0, pendingTerrainTiles - 1);
        settledTerrainTiles += 1;
        finishBufferRequest();
      },
    });

    const contextOptionCandidates: Array<{
      requestWebgl1: boolean;
      webgl: WebGLContextAttributes;
    }> = [
      {
        requestWebgl1: false,
        webgl: { alpha: false, stencil: true, powerPreference: 'high-performance' },
      },
      {
        requestWebgl1: false,
        webgl: {
          alpha: false,
          stencil: true,
          failIfMajorPerformanceCaveat: false,
          powerPreference: 'high-performance',
        },
      },
      {
        requestWebgl1: false,
        webgl: { alpha: false, stencil: true, failIfMajorPerformanceCaveat: false },
      },
      {
        requestWebgl1: false,
        webgl: { alpha: false, stencil: false, failIfMajorPerformanceCaveat: false },
      },
      {
        requestWebgl1: true,
        webgl: {
          alpha: false,
          stencil: true,
          failIfMajorPerformanceCaveat: false,
          powerPreference: 'high-performance',
        },
      },
      {
        requestWebgl1: true,
        webgl: { alpha: false, stencil: true, failIfMajorPerformanceCaveat: false },
      },
      {
        requestWebgl1: true,
        webgl: { alpha: false, stencil: false, failIfMajorPerformanceCaveat: false },
      },
    ];

    const compatibleContextCandidates = contextOptionCandidates.filter((candidate) => {
      try {
        const probeCanvas = document.createElement('canvas');
        const contextName = candidate.requestWebgl1 ? 'webgl' : 'webgl2';
        const gl =
          probeCanvas.getContext(contextName, candidate.webgl) ??
          (candidate.requestWebgl1
            ? probeCanvas.getContext('experimental-webgl', candidate.webgl)
            : null);
        if (!gl) return false;
        const loseCtx = (gl as WebGLRenderingContext).getExtension?.('WEBGL_lose_context') as
          | { loseContext?: () => void }
          | null;
        loseCtx?.loseContext?.();
        return true;
      } catch {
        return false;
      }
    });

    if (compatibleContextCandidates.length === 0) {
      setWebglError('WebGL 3D context is unavailable in this browser.');
      return;
    }

    let viewer: CesiumViewer | null = null;
    let lastViewerError: unknown = null;
    for (const candidate of compatibleContextCandidates) {
      try {
        container.innerHTML = '';
        viewer = new Cesium.Viewer(container, {
          globe: new Cesium.Globe(marsEllipsoid),
          terrainProvider: marsTerrainProvider,
          mapProjection: new Cesium.GeographicProjection(marsEllipsoid),
          contextOptions: candidate,
          showRenderLoopErrors: false,
          baseLayer: false,
          baseLayerPicker: false,
          geocoder: false,
          timeline: false,
          animation: false,
          homeButton: false,
          sceneModePicker: false,
          navigationHelpButton: false,
          fullscreenButton: false,
          infoBox: false,
          selectionIndicator: false,
          creditContainer: document.createElement('div'),
        });
        break;
      } catch (err) {
        lastViewerError = err;
        container.innerHTML = '';
      }
    }

    if (!viewer) {
      setWebglError(
        lastViewerError instanceof Error
          ? `WebGL 3D Globe failed to initialize: ${lastViewerError.message}`
          : 'WebGL 3D context is unavailable in this browser.'
      );
      return;
    }

    // Enable the fixed, camera-relative terminator only in Optical mode.
    const initialShadowEnabled =
      sunShadowEnabledRef.current && mapStyleRef.current === 'optical';
    viewer.scene.globe.enableLighting = initialShadowEnabled;
    const marsSun = new Cesium.Sun();
    marsSun.show = true;
    viewer.scene.sun = marsSun;
    viewer.scene.globe.dynamicAtmosphereLighting = initialShadowEnabled;
    viewer.scene.globe.dynamicAtmosphereLightingFromSun = false;

    viewerRef.current = viewer;
    // Keep camera glides on a continuous render loop and allow high-refresh displays to render
    // above the default 60 FPS target without changing scene resolution or visual styling.
    (viewer as any).targetFrameRate = 240;
    (viewer.scene as any).requestRenderMode = false;

    // Rendering performance: cap the WebGL backbuffer on High-DPI screens (full devicePixelRatio
    // is wasteful) and relax it to 1.0 on touch/mobile devices where fill rate is the bottleneck.
    const mobileOrTouch = isMobileOrTouchDevice();
    viewer.resolutionScale = mobileOrTouch
      ? MOBILE_RESOLUTION_SCALE
      : Math.min(window.devicePixelRatio || 1, DESKTOP_MAX_RESOLUTION_SCALE);

    // Enable hardware MSAA for smooth 3D terrain/orbit silhouettes while keeping FXAA off
    // so screen-space post-processing never blurs 3D Cesium text labels.
    try {
      if (viewer.scene.msaaSupported !== false) {
        viewer.scene.msaaSamples = mobileOrTouch ? 2 : 4;
      }
    } catch {
      // Safe fallback when WebGL2 MSAA is unavailable
    }
    if (viewer.scene.postProcessStages?.fxaa) {
      viewer.scene.postProcessStages.fxaa.enabled = false;
    }

    // Smooth continuous camera motion requires the render loop to run every frame.
    viewer.scene.requestRenderMode = false;

    viewer.imageryLayers.removeAll(true);

    viewer.cesiumWidget.screenSpaceEventHandler.removeInputAction(
      Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK
    );

    const controller = viewer.scene.screenSpaceCameraController;
    controller.enableCollisionDetection = false;
    controller.minimumZoomDistance = MIN_CAMERA_HEIGHT_METERS;
    controller.maximumZoomDistance = MAX_CAMERA_HEIGHT_METERS;
    controller.enableZoom = true;
    controller.enableRotate = !siteAnalysisModeRef.current;
    controller.enableTilt = true;
    controller.enableTranslate = !siteAnalysisModeRef.current;
    controller.zoomFactor = 5.0 * CAMERA_INPUT_SENSITIVITY_MULTIPLIER * ZOOM_SPEED_MULTIPLIER;
    controller.inertiaZoom = 0.85;
    controller.inertiaSpin = 0.94;
    controller.inertiaTranslate = 0.94;
    controller.maximumMovementRatio = 0.05;
    controller.bounceAnimationTime = 0;
    controller.zoomEventTypes = [
      Cesium.CameraEventType.WHEEL,
      {
        eventType: Cesium.CameraEventType.WHEEL,
        modifier: Cesium.KeyboardEventModifier.CTRL,
      },
      Cesium.CameraEventType.PINCH,
    ];
    controller.tiltEventTypes = [
      Cesium.CameraEventType.PINCH,
      Cesium.CameraEventType.RIGHT_DRAG,
      {
        eventType: Cesium.CameraEventType.LEFT_DRAG,
        modifier: Cesium.KeyboardEventModifier.CTRL,
      },
    ];

    // Equal R/G scattering coefficients avoid red-over-green optical extinction inversion,
    // while hueShift (-0.088) and saturationShift (0.24) produce a deep warm amber-orange Martian sky at 2x scale.
    const marsRayleighCoeff = new Cesium.Cartesian3(0.85e-5, 0.85e-5, 0.0);
    const marsMieCoeff = new Cesium.Cartesian3(1.55e-5, 1.55e-5, 0.0);

    viewer.scene.backgroundColor = new Cesium.Color(0.0, 0.0, 0.0, 1.0);
    viewer.scene.highDynamicRange = false;
    const marsSkyAtmosphere = new Cesium.SkyAtmosphere(marsEllipsoid);
    marsSkyAtmosphere.show = false;
    viewer.scene.skyAtmosphere = marsSkyAtmosphere;

    viewer.scene.globe.baseColor = Cesium.Color.BLACK;
    viewer.scene.globe.preloadSiblings = false;
    viewer.scene.globe.preloadAncestors = true;
    viewer.scene.globe.tileCacheSize = 1600;
    viewer.scene.globe.maximumScreenSpaceError = mobileOrTouch
      ? MOBILE_MAXIMUM_SCREEN_SPACE_ERROR
      : DESKTOP_MAXIMUM_SCREEN_SPACE_ERROR;
    viewer.scene.verticalExaggeration = verticalExaggerationRef.current;
    // Keep the Optical terminator active at every zoom level, but never shade
    // the scientific Radiation, Temperature, or Elevation map styles.
    viewer.scene.globe.enableLighting = initialShadowEnabled;
    viewer.scene.globe.dynamicAtmosphereLighting = false;
    viewer.scene.globe.dynamicAtmosphereLightingFromSun = false;
    viewer.scene.globe.showGroundAtmosphere = false;
    viewer.scene.globe.nightFadeInDistance = 10_000_000.0;
    viewer.scene.globe.nightFadeOutDistance = 50_000_000.0;
    if (viewer.scene.fog) {
      viewer.scene.fog.enabled = false;
      viewer.scene.fog.density = 0.0;
      viewer.scene.fog.minimumBrightness = 0.34;
      viewer.scene.fog.screenSpaceErrorFactor = 2.0;
    }
    // Keep globe lighting active at every supported camera altitude; do not fade the night-side shadow with zoom.
    viewer.scene.globe.lightingFadeOutDistance = 1_000_000_000;
    viewer.scene.globe.lightingFadeInDistance = 1_000_000_000;
    viewer.scene.globe.atmosphereLightIntensity = 0.0;
    viewer.scene.globe.depthTestAgainstTerrain = true;
    (viewer.scene.globe as any).lambertDiffuseMultiplier = 0.85;
    (viewer.scene.globe as any).showWaterEffect = false;

    viewer.scene.moon = undefined;

    // Keep the Tycho-2 starfield, but rotate the background 180 degrees around
    // its north/south axis without rotating Mars or changing the camera.
    const starfieldFaceUrls = {
      positiveX: `${TYCHO_STARFIELD_SKYBOX_BASE}px.jpg`,
      negativeX: `${TYCHO_STARFIELD_SKYBOX_BASE}mx.jpg`,
      positiveY: `${TYCHO_STARFIELD_SKYBOX_BASE}py.jpg`,
      negativeY: `${TYCHO_STARFIELD_SKYBOX_BASE}my.jpg`,
      positiveZ: `${TYCHO_STARFIELD_SKYBOX_BASE}pz.jpg`,
      negativeZ: `${TYCHO_STARFIELD_SKYBOX_BASE}mz.jpg`,
    };
    const starfieldSkyBox = new Cesium.SkyBox({ sources: starfieldFaceUrls });
    starfieldSkyBox.show = true;
    viewer.scene.skyBox = starfieldSkyBox;

    // A 180-degree rotation around the celestial Z axis swaps opposite X/Y
    // faces; each cube face is also turned 180 degrees to preserve edge alignment.
    const loadRotatedStarfieldFace = (url: string): Promise<HTMLCanvasElement> =>
      new Promise((resolve, reject) => {
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const context = canvas.getContext('2d');
          if (!context) {
            reject(new Error('Could not prepare a rotated starfield face.'));
            return;
          }
          context.translate(canvas.width, canvas.height);
          context.rotate(Math.PI);
          context.drawImage(image, 0, 0);
          resolve(canvas);
        };
        image.onerror = () => reject(new Error(`Could not load starfield face: ${url}`));
        image.src = url;
      });

    let starfieldSettled = false;
    void Promise.all([
      loadRotatedStarfieldFace(starfieldFaceUrls.negativeX),
      loadRotatedStarfieldFace(starfieldFaceUrls.positiveX),
      loadRotatedStarfieldFace(starfieldFaceUrls.negativeY),
      loadRotatedStarfieldFace(starfieldFaceUrls.positiveY),
      loadRotatedStarfieldFace(starfieldFaceUrls.positiveZ),
      loadRotatedStarfieldFace(starfieldFaceUrls.negativeZ),
    ])
      .then(([positiveX, negativeX, positiveY, negativeY, positiveZ, negativeZ]) => {
        if (viewer.isDestroyed()) return;
        const rotatedStarfieldSkyBox = new Cesium.SkyBox({
          sources: {
            positiveX,
            negativeX,
            positiveY,
            negativeY,
            positiveZ,
            negativeZ,
          } as any,
        });
        rotatedStarfieldSkyBox.show = viewer.scene.skyBox?.show ?? true;
        viewer.scene.skyBox = rotatedStarfieldSkyBox;
      })
      .catch((error) => {
        // Retain the original starfield if the rotated cube faces cannot be prepared.
        console.warn('[MarsGlobe] Could not rotate starfield background:', error);
      })
      .finally(() => {
        starfieldSettled = true;
      });

    const removeRenderError = viewer.scene.renderError?.addEventListener(
      (_scene: unknown, error: unknown) => {
        const message = error instanceof Error ? error.message : String(error ?? 'Unknown WebGL render error');
        console.error('[MarsGlobe] Cesium render error:', message);
        setWebglError(`3D Globe encountered a rendering error: ${message}`);
      }
    );

    const configureLayerFiltering = (layer: CesiumImageryLayer) => {
      layer.magnificationFilter = Cesium.TextureMagnificationFilter.LINEAR;
      layer.minificationFilter = Cesium.TextureMinificationFilter.LINEAR;
      // Preserve the Sun-lit day side and let native globe lighting darken the night side.
      layer.dayAlpha = 1.0;
      layer.nightAlpha =
        sunShadowEnabledRef.current && mapStyleRef.current === 'optical' ? 0.0 : 1.0;
    };

    // 1. Optical Base Layer: Viking Color Mosaic 232m (natural daytime color)
    const vikingProvider = new Cesium.WebMapTileServiceImageryProvider({
      url: 'https://trek.nasa.gov/tiles/Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m/1.0.0/{Style}/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}.jpg',
      layer: 'Mars_Viking_MDIM21_ClrMosaic_global_232m',
      style: 'default',
      format: 'image/jpeg',
      tileMatrixSetID: 'default028mm',
      maximumLevel: 7,
      tilingScheme: marsTilingScheme,
    });
    let pendingOpticalImages = 0;
    let completedOpticalImages = 0;
    let settledOpticalImages = 0;
    const vikingProviderWithRequest = vikingProvider as {
      requestImage?: (
        col: number,
        row: number,
        level: number,
        request?: unknown
      ) => Promise<unknown> | undefined;
    };
    const rawVikingRequestImage = vikingProviderWithRequest.requestImage?.bind(vikingProvider);
    if (rawVikingRequestImage) {
      vikingProviderWithRequest.requestImage = (
        col: number,
        row: number,
        level: number,
        request?: unknown
      ) => {
        const promise = rawVikingRequestImage(col, row, level, request);
        if (promise && typeof promise.then === 'function') {
          pendingOpticalImages += 1;
          pendingTrackedImages += 1;
          beginBufferRequest();
          return promise.then(
            (img: unknown) => {
              pendingOpticalImages = Math.max(0, pendingOpticalImages - 1);
              pendingTrackedImages = Math.max(0, pendingTrackedImages - 1);
              settledOpticalImages += 1;
              if (img) completedOpticalImages += 1;
              finishBufferRequest();
              return img;
            },
            (err: unknown) => {
              pendingOpticalImages = Math.max(0, pendingOpticalImages - 1);
              pendingTrackedImages = Math.max(0, pendingTrackedImages - 1);
              settledOpticalImages += 1;
              finishBufferRequest();
              throw err;
            }
          );
        }
        return promise;
      };
    }
    const unbindVikingErr = vikingProvider.errorEvent.addEventListener((e: { retry?: boolean }) => {
      if (e) e.retry = false;
    });
    const opticalLayer = viewer.imageryLayers.addImageryProvider(vikingProvider);
    configureLayerFiltering(opticalLayer);
    opticalLayer.show = true;
    // Start at orbital (far) grading; post-render loop blends toward sandy near-surface look
    opticalLayer.hue = OPTICAL_COLOR_FAR.hue;
    opticalLayer.contrast = OPTICAL_COLOR_FAR.contrast;
    opticalLayer.brightness = OPTICAL_COLOR_FAR.brightness;
    opticalLayer.saturation = OPTICAL_COLOR_FAR.saturation;
    opticalLayer.gamma = OPTICAL_COLOR_FAR.gamma;
    vikingLayerRef.current = opticalLayer;

    // 2. Caltech Murray Lab Global CTX Mosaic V01 (5m/px at level 12, color-substituted from Viking)
    const ctxProvider = new Cesium.UrlTemplateImageryProvider({
      url: 'https://astro.arcgis.com/arcgis/rest/services/OnMars/CTX1/MapServer/tile/{z}/{y}/{x}',
      tilingScheme: marsTilingScheme,
      tileWidth: 512,
      tileHeight: 512,
      minimumLevel: 4,
      maximumLevel: 12,
    });
    const ctxProviderWithReq = ctxProvider as {
      requestImage?: (
        col: number,
        row: number,
        level: number,
        request?: unknown
      ) => Promise<unknown> | undefined;
    };
    const rawCtxRequestImage = ctxProviderWithReq.requestImage?.bind(ctxProvider);
    if (rawCtxRequestImage) {
      ctxProviderWithReq.requestImage = (
        col: number,
        row: number,
        level: number,
        request?: unknown
      ) => {
        const promise = rawCtxRequestImage(col, row, level, request);
        if (promise && typeof promise.then === 'function') {
          pendingTrackedImages += 1;
          beginBufferRequest();
          return promise
            .then((img: unknown) => {
              if (!img || camClearanceMetersRef.current >= COLOR_SUBSTITUTION_MAX_ALTITUDE_METERS) {
                return img;
              }
              const rect = marsTilingScheme.tileXYToRectangle(col, row, level);
              return substituteVikingColorOnTile(
                img,
                Cesium.Math.toDegrees(rect.west),
                Cesium.Math.toDegrees(rect.south),
                Cesium.Math.toDegrees(rect.east),
                Cesium.Math.toDegrees(rect.north),
                level,
                'ctx'
              );
            })
            .then(
              (result: unknown) => {
                pendingTrackedImages = Math.max(0, pendingTrackedImages - 1);
                finishBufferRequest();
                return result;
              },
              (err: unknown) => {
                pendingTrackedImages = Math.max(0, pendingTrackedImages - 1);
                finishBufferRequest();
                throw err;
              }
            );
        }
        return promise;
      };
    }
    const unbindCtxErr = ctxProvider.errorEvent.addEventListener((e: { retry?: boolean }) => {
      if (e) e.retry = false;
    });
    const ctxLayer = viewer.imageryLayers.addImageryProvider(ctxProvider);
    configureLayerFiltering(ctxLayer);
    ctxLayer.show = false;
    ctxLayer.alpha = 0.0;
    ctxLayer.hue = CTX_COLOR_FAR.hue;
    ctxLayer.contrast = CTX_COLOR_FAR.contrast;
    ctxLayer.brightness = CTX_COLOR_FAR.brightness;
    ctxLayer.saturation = CTX_COLOR_FAR.saturation;
    ctxLayer.gamma = CTX_COLOR_FAR.gamma;
    ctxLayerRef.current = ctxLayer;

    // 2b-raw. Unmodified Grayscale CTX1 layer (zero Viking color synthesis; used for True-Grayscale & Split Compare)
    const ctxRawProvider = new Cesium.UrlTemplateImageryProvider({
      url: 'https://astro.arcgis.com/arcgis/rest/services/OnMars/CTX1/MapServer/tile/{z}/{y}/{x}',
      tilingScheme: marsTilingScheme,
      tileWidth: 512,
      tileHeight: 512,
      minimumLevel: 4,
      maximumLevel: 12,
    });
    trackImageryProviderRequests(ctxRawProvider);
    const unbindCtxRawErr = ctxRawProvider.errorEvent.addEventListener((e: { retry?: boolean }) => {
      if (e) e.retry = false;
    });
    const ctxRawLayer = viewer.imageryLayers.addImageryProvider(ctxRawProvider);
    configureLayerFiltering(ctxRawLayer);
    ctxRawLayer.show = false;
    ctxRawLayer.alpha = 0.0;
    ctxRawLayer.saturation = 0.0;
    ctxRawLayer.contrast = 1.15;
    ctxRawLayerRef.current = ctxRawLayer;

    // 2a-hirise. Close-range selective MRO HiRISE (~0.25m/px) overlays over curated landing sites.
    // Color-substituted dynamically per pixel from Viking's original mosaic so surface colors never wash out.
    const transparentTileFallback = document.createElement('canvas');
    transparentTileFallback.width = 4;
    transparentTileFallback.height = 4;
    const hiriseLayers: CesiumImageryLayer[] = [];
    const unbindHiriseErrs: Array<() => void> = [];
    for (const site of HIRISE_SELECTIVE_SITES) {
      const hiriseProvider = new Cesium.WebMapTileServiceImageryProvider({
        url: `https://trek.nasa.gov/tiles/Mars/EQ/${site.layer}/1.0.0/{Style}/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}.png`,
        layer: site.layer,
        style: 'default',
        format: 'image/png',
        tileMatrixSetID: 'default028mm',
        minimumLevel: 8,
        maximumLevel: site.maxLevel,
        rectangle: Cesium.Rectangle.fromDegrees(
          site.bbox[0],
          site.bbox[1],
          site.bbox[2],
          site.bbox[3]
        ),
        tilingScheme: marsTilingScheme,
      });
      const providerWithReq = hiriseProvider as {
        requestImage?: (
          col: number,
          row: number,
          level: number,
          request?: unknown
        ) => Promise<unknown> | undefined;
      };
      const rawReq = providerWithReq.requestImage?.bind(hiriseProvider);
      if (rawReq) {
        providerWithReq.requestImage = (
          col: number,
          row: number,
          level: number,
          request?: unknown
        ) => {
          const p = rawReq(col, row, level, request);
          if (p && typeof p.then === 'function') {
            pendingTrackedImages += 1;
            beginBufferRequest();
            return p
              .then(
                (img: unknown) => {
                  if (
                    !img ||
                    img === transparentTileFallback ||
                    camClearanceMetersRef.current >= COLOR_SUBSTITUTION_MAX_ALTITUDE_METERS
                  ) {
                    return img;
                  }
                  const rect = marsTilingScheme.tileXYToRectangle(col, row, level);
                  return substituteVikingColorOnTile(
                    img,
                    Cesium.Math.toDegrees(rect.west),
                    Cesium.Math.toDegrees(rect.south),
                    Cesium.Math.toDegrees(rect.east),
                    Cesium.Math.toDegrees(rect.north),
                    level,
                    'hirise'
                  );
                },
                () => transparentTileFallback
              )
              .then(
                (result: unknown) => {
                  pendingTrackedImages = Math.max(0, pendingTrackedImages - 1);
                  finishBufferRequest();
                  return result;
                },
                (err: unknown) => {
                  pendingTrackedImages = Math.max(0, pendingTrackedImages - 1);
                  finishBufferRequest();
                  throw err;
                }
              );
          }
          return p;
        };
      }
      unbindHiriseErrs.push(
        hiriseProvider.errorEvent.addEventListener((e: { retry?: boolean }) => {
          if (e) e.retry = false;
        })
      );
      const hLayer = viewer.imageryLayers.addImageryProvider(hiriseProvider);
      configureLayerFiltering(hLayer);
      hLayer.show = false;
      hLayer.alpha = 0.0;
      hLayer.hue = OPTICAL_COLOR_FAR.hue;
      hLayer.contrast = OPTICAL_COLOR_FAR.contrast;
      hLayer.brightness = OPTICAL_COLOR_FAR.brightness;
      hLayer.gamma = OPTICAL_COLOR_FAR.gamma;
      hLayer.saturation = OPTICAL_COLOR_FAR.saturation;
      hiriseLayers.push(hLayer);
    }
    hiriseLayersRef.current = hiriseLayers;

    // 2a-tint. Progressive ferric-oxide red surface glaze below 500 km (tints grayscale CTX1 too)
    const redTintCanvas = document.createElement('canvas');
    redTintCanvas.width = 8;
    redTintCanvas.height = 8;
    const redTintCtx = redTintCanvas.getContext('2d');
    if (redTintCtx) {
      redTintCtx.fillStyle = '#b83416';
      redTintCtx.fillRect(0, 0, 8, 8);
    }
    const redTintProvider = new Cesium.SingleTileImageryProvider({
      url: redTintCanvas.toDataURL('image/png'),
      tileWidth: 8,
      tileHeight: 8,
      ellipsoid: marsEllipsoid,
    });
    const redTintLayer = viewer.imageryLayers.addImageryProvider(redTintProvider);
    redTintLayer.show = false;
    redTintLayer.alpha = 0.0;
    redTintLayerRef.current = redTintLayer;

    // 2b. 3D Horizon-Emerging Martian Sky Dome Shell:
    //     2,000 km -> 160 km: delicate milky-white planetary limb hug increasing linearly with zoom in
    //     160 km -> 38 km: smooth emergence into warm sandy-peach horizon & dusky-rose / muted-amber sky.
    const horizonAtmosphereMaterial = new Cesium.Material({
      fabric: {
        type: 'MarsHorizonAtmosphereShell',
        uniforms: {
          u_localUpEC: new Cesium.Cartesian3(0.0, 0.0, 1.0),
          u_sunDirEC: new Cesium.Cartesian3(0.66, 0.42, 0.623),
          u_horizonCos: 0.0,
          u_camAltitudeKm: 20000.0,
          u_atmRiseT: 0.0,
          u_orbitalMaxElevRad: 0.25,
          u_opacity: 0.0,
          u_hazeRegulator: 0.55,
          u_shadowEnabled: initialShadowEnabled ? 1.0 : 0.0,
          u_opticalBoost: 1.0,
          u_localDayScale: 1.0,
        },
        source: `
          uniform vec3 u_localUpEC;
          uniform vec3 u_sunDirEC;
          uniform float u_horizonCos;
          uniform float u_camAltitudeKm;
          uniform float u_atmRiseT;
          uniform float u_orbitalMaxElevRad;
          uniform float u_opacity;
          uniform float u_hazeRegulator;
          uniform float u_shadowEnabled;
          uniform float u_opticalBoost;
          uniform float u_localDayScale;

          czm_material czm_getMaterial(czm_materialInput materialInput)
          {
            czm_material material = czm_getDefaultMaterial(materialInput);
            vec3 rayDirEC = normalize(-materialInput.positionToEyeEC);
            vec3 upEC = normalize(u_localUpEC);

            float cosZenith = clamp(dot(rayDirEC, upEC), -1.0, 1.0);
            float rayAngle = asin(cosZenith);
            float horizonAngle = asin(clamp(u_horizonCos, -1.0, 1.0));
            float elevAboveHorizon = rayAngle - horizonAngle;

            // Smooth logarithmic-altitude atmospheric rise (160 km -> 38 km)
            float atmRiseT = clamp(u_atmRiseT, 0.0, 1.0);
            float horizonGlowT = smoothstep(0.0, 0.68, atmRiseT);
            float zenithVeilT = pow(max(atmRiseT, 1e-4), 1.85);

            // Delicate, bounded milky-white orbital limb rim that never clips solid white or vanishes
            float orbitalScale = mix(
              0.0125,
              0.0052,
              clamp((u_camAltitudeKm - 140.0) / 700.0, 0.0, 1.0)
            );
            float orbitalBelowFade = smoothstep(-0.008, 0.003, elevAboveHorizon);
            float shellEdgeFade = mix(
              1.0 - smoothstep(
                u_orbitalMaxElevRad * 0.06,
                u_orbitalMaxElevRad * 0.45,
                max(elevAboveHorizon, 0.0)
              ),
              1.0,
              smoothstep(0.0, 0.28, atmRiseT)
            );
            float orbitalDepth = exp(-max(elevAboveHorizon, 0.0) / orbitalScale) * orbitalBelowFade * shellEdgeFade;
            vec3 orbitalWhitishColor = mix(
              vec3(0.58, 0.62, 0.68),
              vec3(0.67, 0.68, 0.72),
              smoothstep(0.22, 0.92, orbitalDepth)
            );
            float regScale = clamp(0.45 + 0.65 * clamp(u_hazeRegulator, 0.15, 0.85), 0.50, 1.02);
            float orbitalAlpha = pow(max(orbitalDepth, 1e-4), 2.15) * 0.40 * regScale * shellEdgeFade;

            // Low-altitude Martian sky dome: horizon builds first, then upper dusky-rose sky seals overhead
            float scaleAngle = mix(orbitalScale, 0.36, horizonGlowT);
            float belowFade = mix(orbitalBelowFade, 1.0, atmRiseT);
            float opticalDepth = exp(-max(elevAboveHorizon, 0.0) / scaleAngle) * belowFade;

            vec3 sunDirEC = normalize(u_sunDirEC);
            float sunAlign = clamp(dot(rayDirEC, sunDirEC), 0.0, 1.0);
            float mieForward = pow(max(sunAlign, 1e-4), 3.0) * 0.09;
            float orbitalNdotL = dot(rayDirEC, sunDirEC);
            float orbitalDayMask = mix(1.0, 0.18 + 0.82 * smoothstep(-0.42, 0.25, orbitalNdotL), u_shadowEnabled);
            float dayMask = mix(orbitalDayMask, u_localDayScale, horizonGlowT);

            // Softened, less bright dusty-caramel horizon -> muted sandy-peach -> dusky amber -> twilight rose zenith
            vec3 caramelTone = mix(vec3(0.66, 0.54, 0.44), vec3(0.70, 0.58, 0.47), u_opticalBoost);
            vec3 lowerSkyTone = mix(vec3(0.56, 0.44, 0.36), vec3(0.60, 0.47, 0.38), u_opticalBoost);
            vec3 midSkyTone = mix(vec3(0.43, 0.32, 0.26), vec3(0.47, 0.35, 0.29), u_opticalBoost);
            vec3 zenithTone = mix(vec3(0.27, 0.19, 0.18), vec3(0.31, 0.22, 0.20), u_opticalBoost);

            vec3 martianSkyColor = mix(zenithTone, midSkyTone, smoothstep(0.03, 0.34, opticalDepth));
            martianSkyColor = mix(martianSkyColor, lowerSkyTone, smoothstep(0.34, 0.72, opticalDepth));
            martianSkyColor = mix(martianSkyColor, caramelTone, smoothstep(0.72, 0.98, opticalDepth));
            martianSkyColor += vec3(0.07, 0.05, 0.035) * mieForward * (0.25 + 0.75 * opticalDepth);

            float horizonEmergence = exp(-max(elevAboveHorizon, 0.0) / mix(0.05, 0.17, horizonGlowT)) * belowFade;
            martianSkyColor = mix(martianSkyColor, caramelTone, horizonEmergence * horizonGlowT * 0.48);
            martianSkyColor = min(martianSkyColor, vec3(0.74, 0.64, 0.54));

            // Smoothly blend from the orbital limb rim into the full Martian sky
            vec3 skyColor = mix(orbitalWhitishColor, martianSkyColor, horizonGlowT);

            float martianHorizonAlpha = pow(max(opticalDepth, 1e-4), 0.72) * (0.95 + 0.60 * horizonGlowT);
            float skyAlpha = clamp(max(mix(orbitalAlpha, martianHorizonAlpha, horizonGlowT), zenithVeilT), 0.0, 1.0);

            float orbitalGain = mix(0.66, 0.72, u_opticalBoost);
            float martianGain = mix(0.64 + 0.14 * opticalDepth, 0.68 + 0.15 * opticalDepth, u_opticalBoost)
              + atmRiseT * (0.015 + 0.03 * horizonEmergence);
            float surfaceGain = mix(orbitalGain, martianGain, horizonGlowT);

            material.diffuse = vec3(0.0);
            material.emission = clamp(skyColor * surfaceGain * dayMask, vec3(0.0), vec3(0.72));
            material.alpha = clamp(max(skyAlpha * dayMask, zenithVeilT) * u_opacity, 0.0, 1.0);
            return material;
          }
        `,
      },
      translucent: true,
    });
    const horizonAtmospherePrimitive = new Cesium.Primitive({
      geometryInstances: new Cesium.GeometryInstance({
        geometry: new Cesium.EllipsoidGeometry({
          radii: new Cesium.Cartesian3(
            MARS_CONSTANTS.EQUATORIAL_RADIUS + ATMOSPHERE_SHELL_ALTITUDE_METERS,
            MARS_CONSTANTS.EQUATORIAL_RADIUS + ATMOSPHERE_SHELL_ALTITUDE_METERS,
            MARS_CONSTANTS.POLAR_RADIUS + ATMOSPHERE_SHELL_ALTITUDE_METERS
          ),
          vertexFormat: Cesium.MaterialAppearance.MaterialSupport.ALL.vertexFormat,
          stackPartitions: 128,
          slicePartitions: 256,
        }),
      }),
      appearance: new Cesium.MaterialAppearance({
        material: horizonAtmosphereMaterial,
        materialSupport: Cesium.MaterialAppearance.MaterialSupport.ALL,
        flat: true,
        translucent: true,
        closed: false,
        renderState: {
          cull: {
            enabled: true,
            face: Cesium.CullFace.FRONT,
          },
          depthTest: {
            enabled: true,
          },
          depthMask: false,
        },
      }),
      asynchronous: false,
      show: false,
    });
    viewer.scene.primitives.add(horizonAtmospherePrimitive);
    viewer.scene.primitives.lowerToBottom?.(horizonAtmospherePrimitive);
    horizonAtmospherePrimitiveRef.current = horizonAtmospherePrimitive;

    // 2b-horizon. Optical surface horizon haze (1,500 km -> surface atmosphere: milky-white curved-limb veil
    // mimicking orbital Mars photography, warming below 160 km into sandy-peach horizon haze) +
    // tangent-aware silhouette AA (horizon + internal terrain ridgelines + directional high-contrast lines).
    const contextSupportsDepthTexture =
      (viewer.scene as unknown as { context?: { depthTexture?: boolean } }).context
        ?.depthTexture !== false;
    if (Cesium.PostProcessStage && viewer.scene.postProcessStages?.add && contextSupportsDepthTexture) {
      const horizonDistanceFadeStage = new Cesium.PostProcessStage({
        name: 'ares_horizon_distance_fade',
        fragmentShader: `
          uniform sampler2D colorTexture;
          uniform sampler2D depthTexture;
          uniform float u_fadeIntensity;
          uniform float u_horizonDistM;
          uniform float u_marsRadiusM;
          uniform float u_hazeStart;
          uniform float u_atmRiseT;
          uniform float u_hazeRegulator;
          uniform float u_shadowEnabled;
          uniform vec3 u_midFadeColor;
          uniform vec3 u_farFadeColor;
          in vec2 v_textureCoordinates;

          bool isSkyDepth(float d) {
            return d >= 0.999995;
          }

          float getEyeDistM(vec2 fragCoord, float d) {
            vec4 posEC = czm_windowToEyeCoordinates(fragCoord, d);
            return length(posEC.xyz / max(abs(posEC.w), 1e-7));
          }

          vec3 applyOpticalHorizonHaze(vec3 rgb, float distM, float edgeStrength) {
            if (u_fadeIntensity <= 0.002) return rgb;
            float horizonDist = max(2400.0, u_horizonDistM);
            float distRatio = distM / horizonDist;

            // Exact spherical grazing geometry: 0.0 cleanly at nadir/close ground -> 1.0 along curved limb
            float mu = clamp(
              (horizonDist * horizonDist - distM * distM) / max(1.0, 2.0 * u_marsRadiusM * distM),
              0.0,
              1.0
            );
            float orbitalLimbCurve = pow(smoothstep(u_hazeStart, 1.0, 1.0 - mu), 1.8);

            // Low-altitude distance-based aerial perspective fog for near-surface valleys & ridges
            float dNorm = clamp((distRatio - 0.06) / 0.94, 0.0, 1.45);
            float lowAltCurve = dNorm <= 0.0 ? 0.0 : (1.0 - exp(-pow(max(dNorm * 2.05, 1e-4), 1.32)));

            float hazeCurve = mix(orbitalLimbCurve, max(orbitalLimbCurve * 0.42, lowAltCurve), u_atmRiseT);
            float baseLum = dot(rgb, vec3(0.299, 0.587, 0.114));
            // Keep crater shadows softly veiled in horizon fog instead of dropping stark dark specks
            float litWeight = mix(1.0, 0.58 + 0.42 * smoothstep(0.012, 0.10, baseLum), u_shadowEnabled);

            float regClamp = clamp(u_hazeRegulator, 0.15, 0.85);
            float regFactor = 0.58 + 0.58 * regClamp;

            float distanceFade = hazeCurve * u_fadeIntensity * litWeight;
            float edgeBoost = edgeStrength > 0.0
              ? clamp((0.24 + 0.42 * u_fadeIntensity) * litWeight, 0.0, 0.74) * edgeStrength
              : 0.0;
            float rawFade = max(distanceFade, edgeBoost);
            float maxCap = clamp(mix(0.66, 0.78, u_atmRiseT) * regFactor, 0.36, 0.80);
            float fadeAmount = maxCap * (1.0 - exp(-rawFade * 2.15));

            float colorT = mix(smoothstep(0.10, 0.92, orbitalLimbCurve), smoothstep(0.18, 0.92, dNorm), u_atmRiseT);
            vec3 horizonColor = mix(u_midFadeColor, u_farFadeColor, colorT);
            return mix(rgb, horizonColor, fadeAmount);
          }

          void main(void) {
            vec4 baseColor = texture(colorTexture, v_textureCoordinates);
            float rawDepth = texture(depthTexture, v_textureCoordinates).r;
            vec2 texel = 1.0 / max(czm_viewport.zw, vec2(1.0));

            vec2 uvUL = clamp(v_textureCoordinates + vec2(-texel.x,  texel.y), vec2(0.0), vec2(1.0));
            vec2 uvUp = clamp(v_textureCoordinates + vec2(     0.0,  texel.y), vec2(0.0), vec2(1.0));
            vec2 uvUR = clamp(v_textureCoordinates + vec2( texel.x,  texel.y), vec2(0.0), vec2(1.0));
            vec2 uvLt = clamp(v_textureCoordinates + vec2(-texel.x,      0.0), vec2(0.0), vec2(1.0));
            vec2 uvRt = clamp(v_textureCoordinates + vec2( texel.x,      0.0), vec2(0.0), vec2(1.0));
            vec2 uvDL = clamp(v_textureCoordinates + vec2(-texel.x, -texel.y), vec2(0.0), vec2(1.0));
            vec2 uvDn = clamp(v_textureCoordinates + vec2(     0.0, -texel.y), vec2(0.0), vec2(1.0));
            vec2 uvDR = clamp(v_textureCoordinates + vec2( texel.x, -texel.y), vec2(0.0), vec2(1.0));

            float dUL = texture(depthTexture, uvUL).r;
            float dUp = texture(depthTexture, uvUp).r;
            float dUR = texture(depthTexture, uvUR).r;
            float dLt = texture(depthTexture, uvLt).r;
            float dRt = texture(depthTexture, uvRt).r;
            float dDL = texture(depthTexture, uvDL).r;
            float dDn = texture(depthTexture, uvDn).r;
            float dDR = texture(depthTexture, uvDR).r;

            bool isSky = isSkyDepth(rawDepth);
            float sUL = isSkyDepth(dUL) ? 1.0 : 0.0;
            float sUp = isSkyDepth(dUp) ? 1.0 : 0.0;
            float sUR = isSkyDepth(dUR) ? 1.0 : 0.0;
            float sLt = isSkyDepth(dLt) ? 1.0 : 0.0;
            float sRt = isSkyDepth(dRt) ? 1.0 : 0.0;
            float sDL = isSkyDepth(dDL) ? 1.0 : 0.0;
            float sDn = isSkyDepth(dDn) ? 1.0 : 0.0;
            float sDR = isSkyDepth(dDR) ? 1.0 : 0.0;

            float skyNeighbors8 = sUL + sUp + sUR + sLt + sRt + sDL + sDn + sDR;
            float terrainNeighbors8 = 8.0 - skyNeighbors8;
            bool isDirectEdge = (isSky && terrainNeighbors8 > 0.0) || (!isSky && skyNeighbors8 > 0.0);

            vec2 uvUp2 = clamp(v_textureCoordinates + vec2(0.0, 2.0 * texel.y), vec2(0.0), vec2(1.0));
            vec2 uvDn2 = clamp(v_textureCoordinates - vec2(0.0, 2.0 * texel.y), vec2(0.0), vec2(1.0));
            vec2 uvLt2 = clamp(v_textureCoordinates - vec2(2.0 * texel.x, 0.0), vec2(0.0), vec2(1.0));
            vec2 uvRt2 = clamp(v_textureCoordinates + vec2(2.0 * texel.x, 0.0), vec2(0.0), vec2(1.0));
            float dUp2 = texture(depthTexture, uvUp2).r;
            float dDn2 = texture(depthTexture, uvDn2).r;
            float dLt2 = texture(depthTexture, uvLt2).r;
            float dRt2 = texture(depthTexture, uvRt2).r;

            bool nearHorizonBand = isDirectEdge ||
              (isSky && (!isSkyDepth(dUp2) || !isSkyDepth(dDn2) || !isSkyDepth(dLt2) || !isSkyDepth(dRt2))) ||
              (!isSky && (isSkyDepth(dUp2) || isSkyDepth(dDn2) || isSkyDepth(dLt2) || isSkyDepth(dRt2)));

            vec3 cUL = texture(colorTexture, uvUL).rgb;
            vec3 cUp = texture(colorTexture, uvUp).rgb;
            vec3 cUR = texture(colorTexture, uvUR).rgb;
            vec3 cLt = texture(colorTexture, uvLt).rgb;
            vec3 cRt = texture(colorTexture, uvRt).rgb;
            vec3 cDL = texture(colorTexture, uvDL).rgb;
            vec3 cDn = texture(colorTexture, uvDn).rgb;
            vec3 cDR = texture(colorTexture, uvDR).rgb;
            vec3 cUp2 = texture(colorTexture, uvUp2).rgb;
            vec3 cDn2 = texture(colorTexture, uvDn2).rgb;
            vec3 cLt2 = texture(colorTexture, uvLt2).rgb;
            vec3 cRt2 = texture(colorTexture, uvRt2).rgb;

            float distC = isSky ? max(2400.0, u_horizonDistM) : getEyeDistM(gl_FragCoord.xy, rawDepth);
            vec3 terrainRgb = isSky
              ? baseColor.rgb
              : applyOpticalHorizonHaze(baseColor.rgb, distC, skyNeighbors8 > 0.0 ? 1.0 : 0.0);

            // 1. Tangent-aligned morphological AA along the planetary horizon curve
            if (nearHorizonBand) {
              float gx = (sUR + 2.0 * sRt + sDR) - (sUL + 2.0 * sLt + sDL);
              float gy = (sUL + 2.0 * sUp + sUR) - (sDL + 2.0 * sDn + sDR);
              vec2 gradSky = vec2(gx, gy);
              vec2 tangent = length(gradSky) > 1e-4 ? normalize(vec2(-gradSky.y, gradSky.x)) : vec2(1.0, 0.0);

              float skyWeightSum = (isSky ? 4.0 : 0.0)
                + (sUp + sDn + sLt + sRt) * 2.0
                + (sUL + sUR + sDL + sDR) * 1.25;
              float totalWeight = 4.0 + 8.0 + 5.0;

              for (int k = 1; k <= 2; k++) {
                float fk = float(k);
                float wk = k == 1 ? 1.75 : 1.0;
                vec2 uPos = clamp(v_textureCoordinates + tangent * (fk * 1.15) * texel, vec2(0.0), vec2(1.0));
                vec2 uNeg = clamp(v_textureCoordinates - tangent * (fk * 1.15) * texel, vec2(0.0), vec2(1.0));
                skyWeightSum += ((isSkyDepth(texture(depthTexture, uPos).r) ? 1.0 : 0.0)
                  + (isSkyDepth(texture(depthTexture, uNeg).r) ? 1.0 : 0.0)) * wk;
                totalWeight += 2.0 * wk;
              }
              float localSkyFrac = skyWeightSum / max(totalWeight, 1.0);

              if (isSky) {
                vec3 edgeSum = vec3(0.0);
                float edgeCount = 0.0;
                if (sUp < 0.5) { edgeSum += cUp * 2.0; edgeCount += 2.0; }
                if (sDn < 0.5) { edgeSum += cDn * 2.0; edgeCount += 2.0; }
                if (sLt < 0.5) { edgeSum += cLt * 2.0; edgeCount += 2.0; }
                if (sRt < 0.5) { edgeSum += cRt * 2.0; edgeCount += 2.0; }
                if (sUL < 0.5) { edgeSum += cUL; edgeCount += 1.0; }
                if (sUR < 0.5) { edgeSum += cUR; edgeCount += 1.0; }
                if (sDL < 0.5) { edgeSum += cDL; edgeCount += 1.0; }
                if (sDR < 0.5) { edgeSum += cDR; edgeCount += 1.0; }

                vec3 adjTerrain = edgeCount > 0.0
                  ? edgeSum / edgeCount
                  : (!isSkyDepth(dDn2) ? cDn2
                    : (!isSkyDepth(dUp2) ? cUp2
                    : (!isSkyDepth(dLt2) ? cLt2
                    : (!isSkyDepth(dRt2) ? cRt2 : baseColor.rgb))));
                adjTerrain = applyOpticalHorizonHaze(adjTerrain, max(2400.0, u_horizonDistM), 1.0);

                float blendT = isDirectEdge
                  ? clamp((1.0 - localSkyFrac) * 1.15, 0.0, 0.78)
                  : clamp((1.0 - localSkyFrac) * 0.52, 0.0, 0.34);
                out_FragColor = vec4(mix(baseColor.rgb, adjTerrain, blendT), baseColor.a);
                return;
              } else {
                vec3 skySum = vec3(0.0);
                float skyCount = 0.0;
                if (sUp > 0.5) { skySum += cUp * 2.0; skyCount += 2.0; }
                if (sDn > 0.5) { skySum += cDn * 2.0; skyCount += 2.0; }
                if (sLt > 0.5) { skySum += cLt * 2.0; skyCount += 2.0; }
                if (sRt > 0.5) { skySum += cRt * 2.0; skyCount += 2.0; }
                if (sUL > 0.5) { skySum += cUL; skyCount += 1.0; }
                if (sUR > 0.5) { skySum += cUR; skyCount += 1.0; }
                if (sDL > 0.5) { skySum += cDL; skyCount += 1.0; }
                if (sDR > 0.5) { skySum += cDR; skyCount += 1.0; }

                vec3 adjSky = skyCount > 0.0
                  ? skySum / skyCount
                  : (isSkyDepth(dUp2) ? cUp2
                    : (isSkyDepth(dDn2) ? cDn2
                    : (isSkyDepth(dLt2) ? cLt2
                    : (isSkyDepth(dRt2) ? cRt2 : terrainRgb))));
                float blendS = isDirectEdge
                  ? clamp(localSkyFrac * 1.15, 0.0, 0.78)
                  : clamp(localSkyFrac * 0.52, 0.0, 0.34);
                out_FragColor = vec4(mix(terrainRgb, adjSky, blendS), baseColor.a);
                return;
              }
            }

            if (isSky) {
              out_FragColor = baseColor;
              return;
            }

            // 2. Internal terrain ridgeline & cliff contour depth-discontinuity AA
            // Use second-difference (Laplacian) check so smooth tilted terrain slopes at close zoom
            // do not trigger AA blur, firing only on genuine abrupt ridge/cliff silhouettes.
            float distUp = getEyeDistM(gl_FragCoord.xy + vec2(0.0, 1.0), dUp);
            float distDn = getEyeDistM(gl_FragCoord.xy - vec2(0.0, 1.0), dDn);
            float distLt = getEyeDistM(gl_FragCoord.xy - vec2(1.0, 0.0), dLt);
            float distRt = getEyeDistM(gl_FragCoord.xy + vec2(1.0, 0.0), dRt);

            float relUp = abs(distUp - distC) / max(min(distUp, distC), 35.0);
            float relDn = abs(distDn - distC) / max(min(distDn, distC), 35.0);
            float relLt = abs(distLt - distC) / max(min(distLt, distC), 35.0);
            float relRt = abs(distRt - distC) / max(min(distRt, distC), 35.0);
            float maxRelJump = max(max(relUp, relDn), max(relLt, relRt));

            float lapV = abs((distUp - distC) - (distC - distDn)) / max(distC, 45.0);
            float lapH = abs((distRt - distC) - (distC - distLt)) / max(distC, 45.0);
            float maxLap = max(lapV, lapH);

            if (maxRelJump > 0.045 && maxLap > 0.055) {
              vec2 dGrad = vec2(distRt - distLt, distUp - distDn);
              vec2 rTangent = length(dGrad) > 1e-4 ? normalize(vec2(-dGrad.y, dGrad.x)) : vec2(1.0, 0.0);
              vec2 uvT1 = clamp(v_textureCoordinates + rTangent * texel, vec2(0.0), vec2(1.0));
              vec2 uvT2 = clamp(v_textureCoordinates - rTangent * texel, vec2(0.0), vec2(1.0));
              vec3 cT1 = applyOpticalHorizonHaze(texture(colorTexture, uvT1).rgb, distC, 0.0);
              vec3 cT2 = applyOpticalHorizonHaze(texture(colorTexture, uvT2).rgb, distC, 0.0);
              vec3 tangentSmooth = 0.5 * terrainRgb + 0.25 * (cT1 + cT2);

              vec3 jumpRgb = terrainRgb;
              float jumpDist = distC;
              if (relUp >= relDn && relUp >= relLt && relUp >= relRt) {
                jumpRgb = cUp;
                jumpDist = distUp;
              } else if (relDn >= relLt && relDn >= relRt) {
                jumpRgb = cDn;
                jumpDist = distDn;
              } else if (relLt >= relRt) {
                jumpRgb = cLt;
                jumpDist = distLt;
              } else {
                jumpRgb = cRt;
                jumpDist = distRt;
              }
              jumpRgb = applyOpticalHorizonHaze(jumpRgb, jumpDist, 0.0);

              float ridgeBlend = smoothstep(0.045, 0.20, maxRelJump) * 0.44;
              vec3 ridgeAA = mix(tangentSmooth, jumpRgb, ridgeBlend);
              out_FragColor = vec4(ridgeAA, baseColor.a);
              return;
            }

            out_FragColor = vec4(terrainRgb, baseColor.a);
          }
        `,
        uniforms: {
          u_fadeIntensity: 0.0,
          u_horizonDistM: 120000.0,
          u_marsRadiusM: MARS_CONSTANTS.EQUATORIAL_RADIUS,
          u_hazeStart: 0.32,
          u_atmRiseT: 0.0,
          u_hazeRegulator: 0.55,
          u_shadowEnabled: initialShadowEnabled ? 1.0 : 0.0,
          u_midFadeColor: new Cesium.Cartesian3(0.64, 0.64, 0.67),
          u_farFadeColor: new Cesium.Cartesian3(0.70, 0.71, 0.74),
        },
      });
      if (horizonDistanceFadeStage) {
        horizonDistanceFadeStage.enabled = true;
        viewer.scene.postProcessStages.add(horizonDistanceFadeStage);
        horizonSoftenerStageRef.current = horizonDistanceFadeStage;
      }
    }

    // 2c. Global Translucent Limb/Horizon Martian Cloud Shell (full at altitude, fades on zoom-in;
    //     invisible straight-on from the front, emerging along edges/horizons & fading into space)
    const initialCloudOpacity =
      getCloudFadeAlpha(DEFAULT_CAMERA_HEIGHT_METERS) * cloudModeBlendRef.current;
    const showInitialClouds = initialCloudOpacity > 0.003;
    const cloudMaterial = new Cesium.Material({
      fabric: {
        type: 'MarsLimbCloudShell',
        uniforms: {
          image: getGlobalMarsCloudCanvas(),
          u_opacity: showInitialClouds ? initialCloudOpacity : 0.0,
          u_shadowEnabled: initialShadowEnabled ? 1.0 : 0.0,
        },
        source: `
          uniform sampler2D image;
          uniform float u_opacity;
          uniform float u_shadowEnabled;

          czm_material czm_getMaterial(czm_materialInput materialInput)
          {
            czm_material material = czm_getDefaultMaterial(materialInput);
            vec3 normalEC = normalize(materialInput.normalEC);
            vec3 toEyeEC = normalize(materialInput.positionToEyeEC);
            float ndotv = clamp(dot(normalEC, toEyeEC), 0.0, 1.0);

            // Invisible from front center (ndotv >= 0.80); builds across sloping globe edges
            float horizonRamp = smoothstep(0.80, 0.18, ndotv);
            float innerBuild = pow(max(horizonRamp, 1e-4), 1.55) * smoothstep(0.0, 0.02, horizonRamp);

            // Smooth outer fade-out past the solid planet rim into black space
            float outerRamp = smoothstep(0.0, 0.185, ndotv);
            float outerFade = pow(max(outerRamp, 1e-4), 1.2) * smoothstep(0.0, 0.02, outerRamp);
            float limbEnvelope = innerBuild * outerFade;

            vec4 tex = texture(image, materialInput.st);
            float wispDetail = mix(0.52, 1.0, tex.a);
            float sheenRamp = smoothstep(0.56, 0.18, ndotv);
            float limbSheen = pow(max(sheenRamp, 1e-4), 1.4) * smoothstep(0.0, 0.02, sheenRamp) * 0.24;
            float edgeAlpha = limbEnvelope * (wispDetail * 0.56 + limbSheen);

            // Match camera-relative solar terminator shading when sun shadow is enabled
            vec3 lightDirEC = normalize(vec3(0.66, 0.42, 0.623));
            float ndotl = dot(normalEC, lightDirEC);
            float terminator = smoothstep(-0.22, 0.40, ndotl);
            float shadowMask = mix(1.0, 0.03 + 0.97 * terminator, u_shadowEnabled);
            float twilight = smoothstep(-0.18, 0.12, ndotl) * (1.0 - smoothstep(0.12, 0.45, ndotl));

            vec3 cloudColor = mix(tex.rgb, vec3(1.0, 0.96, 0.91), twilight * 0.28 * u_shadowEnabled);
            material.diffuse = cloudColor * mix(0.28, 1.0, shadowMask);
            material.alpha = clamp(edgeAlpha * shadowMask * u_opacity, 0.0, 0.85);
            return material;
          }
        `,
      },
      translucent: true,
    });
    const cloudShellPrimitive = new Cesium.Primitive({
      geometryInstances: new Cesium.GeometryInstance({
        geometry: new Cesium.EllipsoidGeometry({
          radii: new Cesium.Cartesian3(
            MARS_CONSTANTS.EQUATORIAL_RADIUS + CLOUD_SHELL_ALTITUDE_METERS,
            MARS_CONSTANTS.EQUATORIAL_RADIUS + CLOUD_SHELL_ALTITUDE_METERS,
            MARS_CONSTANTS.POLAR_RADIUS + CLOUD_SHELL_ALTITUDE_METERS
          ),
          vertexFormat: Cesium.MaterialAppearance.MaterialSupport.ALL.vertexFormat,
          stackPartitions: 144,
          slicePartitions: 256,
        }),
      }),
      appearance: new Cesium.MaterialAppearance({
        material: cloudMaterial,
        materialSupport: Cesium.MaterialAppearance.MaterialSupport.ALL,
        flat: true,
        translucent: true,
        closed: true,
      }),
      asynchronous: false,
      show: showInitialClouds,
    });
    viewer.scene.primitives.add(cloudShellPrimitive);
    viewer.scene.primitives.lowerToBottom?.(cloudShellPrimitive);
    cloudShellPrimitiveRef.current = cloudShellPrimitive;

    // 3. Grayscale MOLA/HRSC Terrain Relief Base (used beneath Temperature & Elevation modes)
    const reliefShadeProvider = new Cesium.WebMapTileServiceImageryProvider({
      url: 'https://trek.nasa.gov/tiles/Mars/EQ/Mars_MOLA_blend200ppx_HRSC_Shade_clon0dd_200mpp_lzw/1.0.0/{Style}/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}.jpg',
      layer: 'Mars_MOLA_blend200ppx_HRSC_Shade_clon0dd_200mpp_lzw',
      style: 'default',
      format: 'image/jpeg',
      tileMatrixSetID: 'default028mm',
      maximumLevel: 8,
      tilingScheme: marsTilingScheme,
    });
    trackImageryProviderRequests(reliefShadeProvider);
    const unbindShadeErr = reliefShadeProvider.errorEvent.addEventListener((e: { retry?: boolean }) => {
      if (e) e.retry = false;
    });
    const reliefShadeLayer = viewer.imageryLayers.addImageryProvider(reliefShadeProvider);
    configureLayerFiltering(reliefShadeLayer);
    reliefShadeLayer.show = false;
    reliefShadeLayer.alpha = 0.0;
    reliefShadeLayer.saturation = 0.0;
    reliefShadeLayer.contrast = 1.45;
    reliefShadeLayer.brightness = 0.95;
    reliefShadeLayer.gamma = 0.9;
    reliefShadeLayerRef.current = reliefShadeLayer;

    // 4. Multi-Resolution Seasonal Temperature Pyramid (Levels 0-13, bilinear NASA MGS TES)
    const temperatureProvider = createMarsProceduralImageryProvider({
      Cesium,
      tilingScheme: marsTilingScheme,
      mode: 'temperature',
      solarLongitudeLs: temperatureLs,
      maximumLevel: 13,
    });
    trackImageryProviderRequests(temperatureProvider);
    const temperatureLayer = viewer.imageryLayers.addImageryProvider(temperatureProvider);
    configureLayerFiltering(temperatureLayer);
    temperatureLayer.show = false;
    temperatureLayer.alpha = 0.0;
    temperatureLayer.contrast = 1.12;
    temperatureLayerRef.current = temperatureLayer;
    loadedTemperatureLsRef.current = temperatureLs;

    // 5. Multi-Resolution Surface Radiation Pyramid (Levels 0-13, MSL RAD calibrated)
    const radiationProvider = createMarsProceduralImageryProvider({
      Cesium,
      tilingScheme: marsTilingScheme,
      mode: 'radiation',
      maximumLevel: 13,
    });
    trackImageryProviderRequests(radiationProvider);
    const radiationLayer = viewer.imageryLayers.addImageryProvider(radiationProvider);
    configureLayerFiltering(radiationLayer);
    radiationLayer.show = false;
    radiationLayer.alpha = 0.0;
    radiationLayer.contrast = 1.45;
    radiationLayerRef.current = radiationLayer;

    // 6. Multi-Resolution Grayscale Elevation Pyramid (Levels 0-13, crisp below 40 km)
    const elevationProvider = createMarsProceduralImageryProvider({
      Cesium,
      tilingScheme: marsTilingScheme,
      mode: 'elevation',
      maximumLevel: 13,
    });
    trackImageryProviderRequests(elevationProvider);
    const elevationLayer = viewer.imageryLayers.addImageryProvider(elevationProvider);
    configureLayerFiltering(elevationLayer);
    elevationLayer.show = false;
    elevationLayer.alpha = 0.0;
    elevationLayer.saturation = 0.0;
    elevationLayer.contrast = 1.5;
    elevationLayer.gamma = 0.9;
    elevationLayerRef.current = elevationLayer;

    // 7. Multi-Resolution Hydration / Water-Equivalent Hydrogen Pyramid (NASA 2001 Mars Odyssey GRS + NS)
    const waterProvider = createMarsProceduralImageryProvider({
      Cesium,
      tilingScheme: marsTilingScheme,
      mode: 'water',
      maximumLevel: 10,
    });
    trackImageryProviderRequests(waterProvider);
    const waterLayer = viewer.imageryLayers.addImageryProvider(waterProvider);
    configureLayerFiltering(waterLayer);
    waterLayer.show = false;
    waterLayer.alpha = 0.0;
    waterLayerRef.current = waterLayer;

    // Plot Interactive Glowing Pins, Close-Up Spacecraft & Rover Sprites, and Geodesic Measure Entities
    const pinMap = new Map<string, CesiumEntity>();
    const pinMeta = new Map<
      string,
      { category: MarsTarget['category']; isPrimary: boolean; fallbackText: string }
    >();
    const spacecraftMap = new Map<string, CesiumEntity>();
    const roverMap = new Map<string, CesiumEntity>();
    const roverPositions = new Map<string, unknown>();
    const satCloseState = new Map<string, boolean>();
    const roverCloseState = new Map<string, boolean>();
    const surfaceHorizonPoints = new Map<string, unknown>();
    const pinEyeOffset = new Cesium.Cartesian3(0.0, 0.0, -10000.0);
    const zeroEyeOffset = new Cesium.Cartesian3(0.0, 0.0, 0.0);
    const farLabelOffset = new Cesium.Cartesian2(0, -6);
    const closeLabelOffset = new Cesium.Cartesian2(0, 78);
    const roverCloseLabelOffset = new Cesium.Cartesian2(0, 48);
    const getExaggeratedSurfacePosition = (
      latitude: number,
      longitude: number,
      elevationMeters = sampleElevationAt(longitude, latitude),
      offsetMeters = 80
    ) =>
      Cesium.Cartesian3.fromDegrees(
        longitude,
        latitude,
        elevationMeters * viewer.scene.verticalExaggeration + offsetMeters,
        marsEllipsoid
      );
    const createSurfacePositionProperty = (
      latitude: number,
      longitude: number,
      _elevationMeters = sampleElevationAt(longitude, latitude),
      offsetMeters = 80
    ) =>
      new Cesium.CallbackProperty(
        () => getExaggeratedSurfacePosition(
          latitude,
          longitude,
          sampleElevationAt(longitude, latitude),
          offsetMeters
        ),
        false
      );

    const rebuildGraticule = (enabled: boolean, exaggeration: number) => {
      for (const entity of gridEntitiesRef.current) viewer.entities.remove(entity);
      gridEntitiesRef.current = [];
      if (!enabled || viewer.isDestroyed()) return;

      const makeGridPoint = (latitude: number, longitude: number, offsetMeters = 220) =>
        Cesium.Cartesian3.fromDegrees(
          longitude,
          latitude,
          sampleElevationAt(longitude, latitude) * exaggeration + offsetMeters,
          marsEllipsoid
        );
      const addPolyline = (
        id: string,
        positions: unknown[],
        highlighted: boolean,
        equator = false
      ) => {
        const color = equator
          ? Cesium.Color.fromCssColorString('#fbbf24').withAlpha(0.82)
          : highlighted
            ? Cesium.Color.fromCssColorString('#67e8f9').withAlpha(0.7)
            : Cesium.Color.fromCssColorString('#dbeafe').withAlpha(0.34);
        gridEntitiesRef.current.push(
          viewer.entities.add({
            id,
            polyline: {
              positions,
              width: equator ? 2.2 : highlighted ? 1.45 : 0.85,
              arcType: Cesium.ArcType.GEODESIC,
              material: color,
            },
          })
        );
      };
      const addDegreeLabel = (id: string, text: string, latitude: number, longitude: number) => {
        gridEntitiesRef.current.push(
          viewer.entities.add({
            id,
            position: makeGridPoint(latitude, longitude, 850),
            label: {
              show: false,
              text,
              font: '600 12px "Chakra Petch", sans-serif',
              fillColor: Cesium.Color.fromCssColorString('#dbeafe').withAlpha(0.86),
              outlineColor: Cesium.Color.fromCssColorString('#07111c').withAlpha(0.95),
              outlineWidth: 2.5,
              style: Cesium.LabelStyle.FILL_AND_OUTLINE,
              horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
              verticalOrigin: Cesium.VerticalOrigin.CENTER,
              distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 14000000),
            },
          })
        );
      };

      for (let latitude = -75; latitude <= 75; latitude += 15) {
        const positions = [];
        for (let longitude = -180; longitude <= 180; longitude += 3) {
          positions.push(makeGridPoint(latitude, longitude));
        }
        addPolyline(`__mars-grid-lat-${latitude}`, positions, latitude % 30 === 0, latitude === 0);
        if (latitude !== 0 && latitude % 30 === 0) {
          addDegreeLabel(
            `__mars-grid-label-lat-${latitude}`,
            `${Math.abs(latitude)}°${latitude > 0 ? 'N' : 'S'}`,
            latitude,
            0
          );
        }
      }

      for (let longitude = -180; longitude < 180; longitude += 15) {
        const positions = [];
        for (let latitude = -87; latitude <= 87; latitude += 3) {
          positions.push(makeGridPoint(latitude, longitude));
        }
        addPolyline(
          `__mars-grid-lon-${longitude}`,
          positions,
          longitude === 0 || Math.abs(longitude) % 30 === 0
        );
        if (longitude !== 0 && Math.abs(longitude) % 30 === 0) {
          addDegreeLabel(
            `__mars-grid-label-lon-${longitude}`,
            `${Math.abs(longitude)}°${longitude > 0 ? 'E' : 'W'}`,
            0,
            longitude
          );
        }
      }

      addDegreeLabel('__mars-grid-label-airy-zero', '0° E · Airy-0', -5.1, 0);
      rebuildGridRef.current = rebuildGraticule;
    };
    rebuildGridRef.current = rebuildGraticule;

    for (const target of MARS_TARGETS) {
      const colorHex = CATEGORY_COLORS[target.category];
      const cesiumColor = Cesium.Color.fromCssColorString(colorHex);
      const targetElevation = sampleElevationAt(target.longitude, target.latitude);
      const isPrimaryLabel =
        target.category === 'satellite'
          ? PRIMARY_GLOBAL_SATELLITE_IDS.has(target.id)
          : target.category === 'rover'
            ? PRIMARY_GLOBAL_ROVER_IDS.has(target.id)
            : PRIMARY_GLOBAL_LANDMARK_IDS.has(target.id);
      const labelDistanceDisplayCondition = isPrimaryLabel
        ? undefined
        : new Cesium.DistanceDisplayCondition(
            0,
            target.category === 'satellite' ? 8_500_000 : SURFACE_SECONDARY_PIN_MAX_DIST_METERS
          );

      if (target.category === 'satellite' && target.orbit) {
        const positionProperty = new Cesium.CallbackProperty(() => {
          const liveElem = liveOrbiterElementsRef.current[target.id];
          const pos = computeSatelliteCartesian(target, getEffectiveEpochMs(), liveElem);
          return new Cesium.Cartesian3(pos.x, pos.y, pos.z);
        }, false);
        let lastSatelliteLabelUpdate = 0;
        let lastSatelliteLabelLs = -1;
        let satelliteLabelWeatherEnabled = false;
        let satelliteLabelText = target.shortName;
        const satelliteLabelTextProperty = new Cesium.CallbackProperty(() => {
          const weather = weatherEnabledRef.current;
          const temperatureSeason = loadedTemperatureLsRef.current ?? 0;
          if (!weather) {
            satelliteLabelText = target.shortName;
            satelliteLabelWeatherEnabled = false;
            return satelliteLabelText;
          }
          const now = performance.now();
          if (
            !satelliteLabelWeatherEnabled ||
            lastSatelliteLabelLs !== temperatureSeason ||
            now - lastSatelliteLabelUpdate >= 500
          ) {
            const liveElem = liveOrbiterElementsRef.current[target.id];
            const subpoint = computeSatelliteCartesian(target, getEffectiveEpochMs(), liveElem);
            satelliteLabelText = getTargetPinLabel(
              target,
              true,
              temperatureSeason,
              subpoint.latDeg,
              subpoint.lonDeg
            );
            lastSatelliteLabelUpdate = now;
            lastSatelliteLabelLs = temperatureSeason;
            satelliteLabelWeatherEnabled = true;
          }
          return satelliteLabelText;
        }, false);

        const satPin = viewer.entities.add({
          id: target.id,
          name: target.name,
          position: positionProperty,
          show: showSatellitesRef.current,
          billboard: {
            image: createGlowPinDataUri(colorHex, 'satellite', false),
            scale: 0.5,
            verticalOrigin: Cesium.VerticalOrigin.CENTER,
            horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
            eyeOffset: pinEyeOffset,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          label: {
            show: false,
            text: satelliteLabelTextProperty,
            font: isPrimaryLabel
              ? '700 15px "Chakra Petch", sans-serif'
              : '600 13px "Chakra Petch", sans-serif',
            fillColor: Cesium.Color.WHITE,
            outlineColor: Cesium.Color.fromCssColorString('#05070B'),
            outlineWidth: isPrimaryLabel ? 3 : 2.5,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
            pixelOffset: farLabelOffset,
            eyeOffset: pinEyeOffset,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
            distanceDisplayCondition: labelDistanceDisplayCondition,
          },
        });
        pinMap.set(target.id, satPin);
        pinMeta.set(target.id, {
          category: target.category,
          isPrimary: isPrimaryLabel,
          fallbackText: target.shortName,
        });

        const satModelSpec = getSatelliteModelSpec(target.id);
        const satOrientation = new Cesium.CallbackProperty(() => {
          const effMs = getEffectiveEpochMs();
          const liveElem = liveOrbiterElementsRef.current[target.id];
          const p0 = computeSatelliteCartesian(target, effMs, liveElem);
          const p1 = computeSatelliteCartesian(target, effMs + 500, liveElem);
          const posVec = new Cesium.Cartesian3(p0.x, p0.y, p0.z);
          const velVec = Cesium.Cartesian3.subtract(
            new Cesium.Cartesian3(p1.x, p1.y, p1.z),
            posVec,
            new Cesium.Cartesian3()
          );
          if (Cesium.Cartesian3.magnitude(velVec) < 1e-3) {
            return Cesium.Transforms.headingPitchRollQuaternion(
              posVec,
              new Cesium.HeadingPitchRoll(0, 0, 0),
              marsEllipsoid
            );
          }
          const xAxis = Cesium.Cartesian3.normalize(velVec, new Cesium.Cartesian3());
          const zApprox = Cesium.Cartesian3.normalize(posVec, new Cesium.Cartesian3());
          const yAxis = Cesium.Cartesian3.normalize(
            Cesium.Cartesian3.cross(zApprox, xAxis, new Cesium.Cartesian3()),
            new Cesium.Cartesian3()
          );
          const zAxis = Cesium.Cartesian3.normalize(
            Cesium.Cartesian3.cross(xAxis, yAxis, new Cesium.Cartesian3()),
            new Cesium.Cartesian3()
          );
          const rotMat = new Cesium.Matrix3(
            xAxis.x,
            yAxis.x,
            zAxis.x,
            xAxis.y,
            yAxis.y,
            zAxis.y,
            xAxis.z,
            yAxis.z,
            zAxis.z
          );
          return Cesium.Quaternion.fromRotationMatrix(rotMat);
        }, false);

        const spacecraftEntity = viewer.entities.add({
          id: `${target.id}-spacecraft`,
          name: `${target.name} Spacecraft`,
          position: positionProperty,
          orientation: satOrientation,
          show: false,
          properties: {
            modelSpec: satModelSpec,
          },
        });
        spacecraftMap.set(target.id, spacecraftEntity);
        satCloseState.set(target.id, false);

        // Cache body-fixed 360-degree orbit ring points & refresh when Mars rotates > ~15s effective time
        let cachedRingEpochMs = -1;
        let cachedRingSource = '';
        let cachedRingCartesians: unknown[] = [];
        const ringPositions = new Cesium.CallbackProperty(() => {
          if (!showSatellitesRef.current) return [];
          const effMs = getEffectiveEpochMs();
          const liveElem = liveOrbiterElementsRef.current[target.id];
          const srcTag = liveElem?.syncedAtUtc ?? '';
          if (Math.abs(effMs - cachedRingEpochMs) > 15_000 || cachedRingSource !== srcTag) {
            cachedRingEpochMs = effMs;
            cachedRingSource = srcTag;
            cachedRingCartesians = sampleSatelliteOrbitArc(
              target,
              effMs,
              360,
              128,
              false,
              liveElem
            ).map((p) => new Cesium.Cartesian3(p.x, p.y, p.z));
          }
          return cachedRingCartesians;
        }, false);
        const orbitRingEntity = viewer.entities.add({
          id: `${target.id}-orbit-ring`,
          show: showSatellitesRef.current,
          polyline: {
            positions: ringPositions,
            width: 1.25,
            material: cesiumColor.withAlpha(0.22),
          },
        });
        orbitRingEntitiesRef.current.set(target.id, orbitRingEntity);

        let lastWakeSampleAt = 0;
        let cachedWakeEpochMs = -1;
        let cachedWakeSource = '';
        let cachedWakeCartesians: unknown[] = [];
        const wakePositions = new Cesium.CallbackProperty(() => {
          if (!showSatellitesRef.current) return [];
          const now = performance.now();
          const effMs = getEffectiveEpochMs();
          const liveElem = liveOrbiterElementsRef.current[target.id];
          const srcTag = liveElem?.syncedAtUtc ?? '';
          if (
            now - lastWakeSampleAt >= 120 ||
            Math.abs(effMs - cachedWakeEpochMs) > 2500 ||
            cachedWakeSource !== srcTag
          ) {
            lastWakeSampleAt = now;
            cachedWakeEpochMs = effMs;
            cachedWakeSource = srcTag;
            cachedWakeCartesians = sampleSatelliteOrbitArc(
              target,
              effMs,
              100,
              36,
              true,
              liveElem
            ).map((p) => new Cesium.Cartesian3(p.x, p.y, p.z));
          }
          return cachedWakeCartesians;
        }, false);
        const orbitWakeEntity = viewer.entities.add({
          id: `${target.id}-orbit-wake`,
          show: showSatellitesRef.current,
          polyline: {
            positions: wakePositions,
            width: 3.0,
            material: new Cesium.PolylineGlowMaterialProperty({
              glowPower: 0.3,
              taperPower: 0.6,
              color: cesiumColor.withAlpha(0.85),
            }),
          },
        });
        orbitWakeEntitiesRef.current.set(target.id, orbitWakeEntity);
      } else if (target.category === 'rover') {
        // Rovers dynamically bind to live/cached NASA telemetry coordinates when available
        const roverSurfacePos = new Cesium.CallbackProperty(() => {
          const coords = getRoverCoords(target);
          return getExaggeratedSurfacePosition(
            coords.latitude,
            coords.longitude,
            coords.elevationMeters,
            40
          );
        }, false);
        roverPositions.set(target.id, roverSurfacePos);

        const roverPin = viewer.entities.add({
          id: target.id,
          name: target.name,
          position: roverSurfacePos,
          show: showRoversRef.current,
          billboard: {
            image: createGlowPinDataUri(colorHex, 'rover', false),
            scale: 0.5,
            verticalOrigin: Cesium.VerticalOrigin.CENTER,
            horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
            eyeOffset: pinEyeOffset,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          label: {
            show: false,
            text: getTargetPinLabel(target, weatherEnabledRef.current, loadedTemperatureLsRef.current ?? 0),
            font: isPrimaryLabel
              ? '700 15px "Chakra Petch", sans-serif'
              : '600 13px "Chakra Petch", sans-serif',
            fillColor: Cesium.Color.WHITE,
            outlineColor: Cesium.Color.fromCssColorString('#05070B'),
            outlineWidth: isPrimaryLabel ? 3 : 2.5,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
            pixelOffset: farLabelOffset,
            eyeOffset: pinEyeOffset,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
            distanceDisplayCondition: labelDistanceDisplayCondition,
          },
        });
        pinMap.set(target.id, roverPin);
        pinMeta.set(target.id, {
          category: target.category,
          isPrimary: isPrimaryLabel,
          fallbackText: target.shortName,
        });

        const roverModelSpec = getRoverModelSpec(target.id);
        const roverModelPos = new Cesium.CallbackProperty(() => {
          const coords = getRoverCoords(target);
          const groundElev = sampleElevationAt(coords.longitude, coords.latitude);
          const camH = getCameraHeightMeters();
          const lift = Math.max(
            roverModelSpec.heightOffsetMeters ?? 0,
            Math.min(260, camH * 0.022 * (roverModelSpec.centerLiftMultiplier ?? 0.35))
          );
          return getExaggeratedSurfacePosition(coords.latitude, coords.longitude, groundElev, lift);
        }, false);
        const roverHeadingRad = Cesium.Math.toRadians(roverModelSpec.headingDeg ?? 25);
        const roverPitchRad = Cesium.Math.toRadians(roverModelSpec.pitchDeg ?? 0);
        const roverRollRad = Cesium.Math.toRadians(roverModelSpec.rollDeg ?? 0);
        const roverOrientation = new Cesium.CallbackProperty(() => {
          const coords = getRoverCoords(target);
          const pos = getExaggeratedSurfacePosition(
            coords.latitude,
            coords.longitude,
            sampleElevationAt(coords.longitude, coords.latitude),
            0
          );
          return Cesium.Transforms.headingPitchRollQuaternion(
            pos,
            new Cesium.HeadingPitchRoll(roverHeadingRad, roverPitchRad, roverRollRad),
            marsEllipsoid
          );
        }, false);

        const roverModelEntity = viewer.entities.add({
          id: `${target.id}-rover`,
          name: `${target.name} 3D Surface Model`,
          position: roverModelPos,
          orientation: roverOrientation,
          show: false,
          properties: {
            modelSpec: roverModelSpec,
          },
        });
        roverMap.set(target.id, roverModelEntity);
        roverCloseState.set(target.id, false);
      } else {
        const surfacePosition = createSurfacePositionProperty(
          target.latitude,
          target.longitude,
          targetElevation,
          180
        );
        surfaceHorizonPoints.set(target.id, surfacePosition);

        const surfacePin = viewer.entities.add({
          id: target.id,
          name: target.name,
          position: surfacePosition,
          billboard: {
            image: createGlowPinDataUri(colorHex, target.category, false),
            scale: 0.5,
            verticalOrigin: Cesium.VerticalOrigin.CENTER,
            horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
            eyeOffset: pinEyeOffset,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          label: {
            show: false,
            text: getTargetPinLabel(target, weatherEnabledRef.current, loadedTemperatureLsRef.current ?? 0),
            font: isPrimaryLabel
              ? '700 15px "Chakra Petch", sans-serif'
              : '600 13px "Chakra Petch", sans-serif',
            fillColor: Cesium.Color.WHITE,
            outlineColor: Cesium.Color.fromCssColorString('#05070B'),
            outlineWidth: isPrimaryLabel ? 3 : 2.5,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
            pixelOffset: farLabelOffset,
            eyeOffset: pinEyeOffset,
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
            distanceDisplayCondition: labelDistanceDisplayCondition,
          },
        });
        pinMap.set(target.id, surfacePin);
        pinMeta.set(target.id, {
          category: target.category,
          isPrimary: isPrimaryLabel,
          fallbackText: target.shortName,
        });
      }
    }

    pinEntitiesRef.current = pinMap;
    spacecraftEntitiesRef.current = spacecraftMap;
    roverEntitiesRef.current = roverMap;

    const attachLazy3DModel = (entity: CesiumEntity, spec: SpacecraftModelSpec) => {
      if (entity.model) return;
      entity.model = new Cesium.ModelGraphics({
        uri: spec.uri,
        scale: spec.scale,
        minimumPixelSize: spec.minimumPixelSize,
        maximumScale: spec.maximumScale,
        runAnimations: true,
        shadows: Cesium.ShadowMode.DISABLED,
        incrementallyLoadTextures: true,
      });
    };

    attachTargetModelRef.current = (target: MarsTarget) => {
      if (target.category === 'satellite') {
        const entity = spacecraftMap.get(target.id);
        if (entity) attachLazy3DModel(entity, getSatelliteModelSpec(target.id));
      } else if (target.category === 'rover') {
        const entity = roverMap.get(target.id);
        if (entity) attachLazy3DModel(entity, getRoverModelSpec(target.id));
      }
    };

    // Adaptive marker & polyline vertical clearance so <1 km points hug the surface without floating
    const getCameraHeightMeters = () => {
      const carto = marsEllipsoid.cartesianToCartographic(viewer.camera.positionWC);
      if (!carto) return DEFAULT_CAMERA_HEIGHT_METERS;
      if (carto.height > 150_000) return Math.max(0, carto.height);
      const groundElev = sampleElevationAt(Cesium.Math.toDegrees(carto.longitude), Cesium.Math.toDegrees(carto.latitude));
      return Math.max(0, carto.height - groundElev);
    };
    const getCameraDetailLevel = () => {
      const h = getCameraHeightMeters();
      if (h < 180) return 18;
      if (h < 700) return 17;
      if (h < 2_500) return 16;
      if (h < 9_000) return 14;
      if (h < 35_000) return 11;
      if (h < 120_000) return 8;
      if (h < 350_000) return 6;
      return 4;
    };
    const getAdaptiveMarkerOffset = (maxOffset = 40, minOffset = 0.4) =>
      Math.max(minOffset, Math.min(maxOffset, getCameraHeightMeters() * 0.00045));

    // Visual terrain-climbing helpers (keep real point-to-point distance math strictly untouched)
    const sampleClimbingElevations = (latDeg: number, lonDeg: number) => ({
      latDeg,
      lonDeg,
      elev0: sampleElevationAt(lonDeg, latDeg),
      elev4: sampleElevationAt(lonDeg, latDeg),
      elev11: sampleElevationAt(lonDeg, latDeg),
    });
    const resolveLodClimbElevMeters = (
      sample: { elev0: number; elev4: number; elev11: number },
      camHeight: number
    ) => {
      if (camHeight < 12_000) return sample.elev11;
      if (camHeight < 80_000) return Math.max(sample.elev4, sample.elev11);
      return Math.max(sample.elev0, sample.elev4, sample.elev11);
    };
    const computePathClearanceMeters = (camHeight: number, segLenMeters: number) => {
      const chordSag = (segLenMeters * segLenMeters) / (8 * MARS_CONSTANTS.EQUATORIAL_RADIUS);
      return Math.max(
        1.0,
        Math.min(160, chordSag * 1.15 + Math.max(camHeight * 0.0005, segLenMeters * 0.012))
      );
    };
    const buildVisualClimbingPositions = (
      samples: Array<{
        latDeg: number;
        lonDeg: number;
        elev0: number;
        elev4: number;
        elev11: number;
      }>,
      spanMeters: number,
      clearanceMultiplier = 1.0
    ) => {
      const camHeight = getCameraHeightMeters();
      const segLen = spanMeters / Math.max(1, samples.length - 1);
      const clearance = computePathClearanceMeters(camHeight, segLen) * clearanceMultiplier;
      const exag = viewer.scene.verticalExaggeration;
      return samples.map((s) =>
        Cesium.Cartesian3.fromDegrees(
          s.lonDeg,
          s.latDeg,
          resolveLodClimbElevMeters(s, camHeight) * exag + clearance,
          marsEllipsoid
        )
      );
    };

    // Geodesic Measure Tool Entities (Minimal 7px Yellow Dots Only + Live Dashed / Locked Solid Terrain-Climbing Line)
    const ms = measureStateRef.current;
    ms.pointAEntity = viewer.entities.add({
      id: '__measure-point-a',
      show: false,
      position: new Cesium.CallbackProperty(
        () => {
          if (!ms.pointA) return Cesium.Cartesian3.fromDegrees(0, 0, 0, marsEllipsoid);
          const camHeight = getCameraHeightMeters();
          const activeSamples =
            ms.lockedVisualSamples.length >= 2
              ? ms.lockedVisualSamples
              : ms.previewVisualSamples;
          const activeSpan =
            ms.lockedVisualSamples.length >= 2 ? ms.lockedSpanMeters : ms.previewSpanMeters;
          const segLen =
            activeSamples.length >= 2 ? activeSpan / (activeSamples.length - 1) : 0;
          const clearance = Math.max(1.2, computePathClearanceMeters(camHeight, segLen));
          const elevMeters = ms.pointA.visualSample
            ? resolveLodClimbElevMeters(ms.pointA.visualSample, camHeight)
            : ms.pointA.elevMeters;
          return getExaggeratedSurfacePosition(
            ms.pointA.latDeg,
            ms.pointA.lonDeg,
            elevMeters,
            clearance
          );
        },
        false
      ),
      point: {
        pixelSize: 7,
        color: Cesium.Color.YELLOW,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 1.5,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    ms.pointBEntity = viewer.entities.add({
      id: '__measure-point-b',
      show: false,
      position: new Cesium.CallbackProperty(
        () => {
          if (!ms.pointB) return Cesium.Cartesian3.fromDegrees(0, 0, 0, marsEllipsoid);
          const camHeight = getCameraHeightMeters();
          const segLen =
            ms.lockedVisualSamples.length >= 2
              ? ms.lockedSpanMeters / (ms.lockedVisualSamples.length - 1)
              : 0;
          const clearance = Math.max(1.2, computePathClearanceMeters(camHeight, segLen));
          const elevMeters = ms.pointB.visualSample
            ? resolveLodClimbElevMeters(ms.pointB.visualSample, camHeight)
            : ms.pointB.elevMeters;
          return getExaggeratedSurfacePosition(
            ms.pointB.latDeg,
            ms.pointB.lonDeg,
            elevMeters,
            clearance
          );
        },
        false
      ),
      point: {
        pixelSize: 7,
        color: Cesium.Color.YELLOW,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 1.5,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    ms.previewLineEntity = viewer.entities.add({
      id: '__measure-preview-line',
      show: false,
      polyline: {
        positions: new Cesium.CallbackProperty(() => {
          if (ms.previewVisualSamples.length >= 2) {
            return buildVisualClimbingPositions(ms.previewVisualSamples, ms.previewSpanMeters);
          }
          return [];
        }, false),
        width: 3,
        arcType: Cesium.ArcType.NONE,
        material: new Cesium.PolylineDashMaterialProperty({
          color: Cesium.Color.fromCssColorString('#22D3EE'),
          dashLength: 14,
        }),
        depthFailMaterial: new Cesium.PolylineDashMaterialProperty({
          color: Cesium.Color.fromCssColorString('#22D3EE').withAlpha(0.75),
          dashLength: 14,
        }),
      },
    });
    ms.lockedLineEntity = viewer.entities.add({
      id: '__measure-locked-line',
      show: false,
      polyline: {
        positions: new Cesium.CallbackProperty(() => {
          if (ms.lockedVisualSamples.length >= 2) {
            return buildVisualClimbingPositions(ms.lockedVisualSamples, ms.lockedSpanMeters);
          }
          return [];
        }, false),
        width: 3.5,
        arcType: Cesium.ArcType.NONE,
        material: new Cesium.PolylineGlowMaterialProperty({
          glowPower: 0.25,
          color: Cesium.Color.fromCssColorString('#22D3EE'),
        }),
        depthFailMaterial: new Cesium.PolylineGlowMaterialProperty({
          glowPower: 0.25,
          color: Cesium.Color.fromCssColorString('#22D3EE').withAlpha(0.82),
        }),
      },
    });

    // Optimal Survival Route Pathfinder Entities
    const rs = routeStateRef.current;
    rs.startEntity = viewer.entities.add({
      id: '__route-start',
      show: false,
      position: new Cesium.CallbackProperty(
        () =>
          rs.start
            ? getExaggeratedSurfacePosition(
                rs.start.latDeg,
                rs.start.lonDeg,
                rs.start.elevMeters,
                getAdaptiveMarkerOffset(180, 0.8)
              )
            : Cesium.Cartesian3.fromDegrees(0, 0, 0, marsEllipsoid),
        false
      ),
      point: {
        pixelSize: 10,
        color: Cesium.Color.fromCssColorString('#10B981'),
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        show: false,
        text: 'START',
        font: '700 12px "Chakra Petch", sans-serif',
        fillColor: Cesium.Color.fromCssColorString('#6EE7B7'),
        outlineColor: Cesium.Color.fromCssColorString('#05070B'),
        outlineWidth: 3,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        pixelOffset: new Cesium.Cartesian2(0, -12),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    rs.destEntity = viewer.entities.add({
      id: '__route-dest',
      show: false,
      position: new Cesium.CallbackProperty(
        () =>
          rs.destination
            ? getExaggeratedSurfacePosition(
                rs.destination.latDeg,
                rs.destination.lonDeg,
                rs.destination.elevMeters,
                getAdaptiveMarkerOffset(180, 0.8)
              )
            : Cesium.Cartesian3.fromDegrees(0, 0, 0, marsEllipsoid),
        false
      ),
      point: {
        pixelSize: 10,
        color: Cesium.Color.fromCssColorString('#22D3EE'),
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
      label: {
        show: false,
        text: 'DEST',
        font: '700 12px "Chakra Petch", sans-serif',
        fillColor: Cesium.Color.fromCssColorString('#67E8F9'),
        outlineColor: Cesium.Color.fromCssColorString('#05070B'),
        outlineWidth: 3,
        style: Cesium.LabelStyle.FILL_AND_OUTLINE,
        verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
        pixelOffset: new Cesium.Cartesian2(0, -12),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    rs.directLineEntity = viewer.entities.add({
      id: '__route-direct-line',
      show: false,
      polyline: {
        positions: [],
        width: 2,
        arcType: Cesium.ArcType.NONE,
        material: new Cesium.PolylineDashMaterialProperty({
          color: Cesium.Color.fromCssColorString('#94A3B8').withAlpha(0.8),
          dashLength: 16,
        }),
        depthFailMaterial: new Cesium.PolylineDashMaterialProperty({
          color: Cesium.Color.fromCssColorString('#94A3B8').withAlpha(0.72),
          dashLength: 16,
        }),
      },
    });
    rs.optimalLineEntity = viewer.entities.add({
      id: '__route-optimal-line',
      show: false,
      polyline: {
        positions: [],
        width: 4,
        arcType: Cesium.ArcType.NONE,
        material: new Cesium.PolylineGlowMaterialProperty({
          glowPower: 0.35,
          color: Cesium.Color.fromCssColorString('#10B981').withAlpha(0.95),
        }),
        depthFailMaterial: new Cesium.PolylineGlowMaterialProperty({
          glowPower: 0.35,
          color: Cesium.Color.fromCssColorString('#10B981').withAlpha(0.85),
        }),
      },
    });

    createSurfacePositionFnRef.current = createSurfacePositionProperty;

    // Pencil Freehand Site Habitability Selection Entities (terrain-climbing perimeter + draped triangulated mesh)
    const sr = sitePolyStateRef.current;
    const sitePolyColor = Cesium.Color.fromCssColorString('#F59E0B');

    const appendSegmentRingSamples = (
      targetSamples: Array<{
        latDeg: number;
        lonDeg: number;
        elev0: number;
        elev4: number;
        elev11: number;
        pickedElevMeters?: number;
      }>,
      fromLat: number,
      fromLon: number,
      toLat: number,
      toLon: number,
      steps: number,
      skipFirst: boolean,
      fromPickedElev?: number,
      toPickedElev?: number
    ) => {
      let dLon = toLon - fromLon;
      if (dLon > 180) dLon -= 360;
      if (dLon < -180) dLon += 360;
      const start = skipFirst ? 1 : 0;
      for (let i = start; i <= steps; i++) {
        const t = i / steps;
        const lat = fromLat + (toLat - fromLat) * t;
        const lon = wrapLongitudeDeg(fromLon + dLon * t);
        const pickedElevMeters =
          i === 0
            ? fromPickedElev
            : i === steps
              ? toPickedElev
              : undefined;
        targetSamples.push({
          ...sampleClimbingElevations(lat, lon),
          ...(pickedElevMeters !== undefined ? { pickedElevMeters } : {}),
        });
      }
    };

    const buildSitePolygonRingSamples = (
      vertices: Array<SitePolygonVertex & { pickedElevMeters?: number }>,
      closeLoop = true
    ) => {
      if (vertices.length === 0) return [];
      if (vertices.length === 1) {
        return [
          {
            ...sampleClimbingElevations(vertices[0].latDeg, vertices[0].lonDeg),
            ...(vertices[0].pickedElevMeters !== undefined
              ? { pickedElevMeters: vertices[0].pickedElevMeters }
              : {}),
          },
        ];
      }
      const samples: Array<{
        latDeg: number;
        lonDeg: number;
        elev0: number;
        elev4: number;
        elev11: number;
        pickedElevMeters?: number;
      }> = [];
      const edgeCount = closeLoop ? vertices.length : vertices.length - 1;

      for (let i = 0; i < edgeCount; i++) {
        const a = vertices[i];
        const b = vertices[(i + 1) % vertices.length];
        let dLon = b.lonDeg - a.lonDeg;
        if (dLon > 180) dLon -= 360;
        if (dLon < -180) dLon += 360;
        const degDist = Math.hypot(dLon, b.latDeg - a.latDeg);
        const steps = Math.max(1, Math.min(24, Math.ceil(degDist / 0.35)));
        appendSegmentRingSamples(
          samples,
          a.latDeg,
          a.lonDeg,
          b.latDeg,
          b.lonDeg,
          steps,
          i > 0,
          a.pickedElevMeters,
          b.pickedElevMeters
        );
      }
      return samples;
    };

    const removeSiteFillPrimitive = () => {
      if (sr.fillPrimitive && !viewer.isDestroyed()) {
        viewer.scene.primitives.remove(sr.fillPrimitive);
      }
      if (sr.fillDepthFailPrimitive && !viewer.isDestroyed()) {
        viewer.scene.primitives.remove(sr.fillDepthFailPrimitive);
      }
      sr.fillPrimitive = null;
      sr.fillDepthFailPrimitive = null;
      sr.fillSampleCartesians = [];
    };

    const rebuildSitePolygonFillPrimitive = (vertices: SitePolygonVertex[], detailLevel: number) => {
      removeSiteFillPrimitive();
      if (viewer.isDestroyed() || vertices.length < 3) {
        sr.builtDetailLevel = detailLevel;
        return;
      }

      const mesh = triangulateFreehandMarsPolygon(vertices);
      if (!mesh || mesh.triangles.length === 0) {
        sr.builtDetailLevel = detailLevel;
        return;
      }

      const camHeight = getCameraHeightMeters();
      const fillClearance = Math.max(0.4, Math.min(6, camHeight * 0.00003));
      const exag = viewer.scene.verticalExaggeration;

      const positions = new Float64Array(mesh.vertices.length * 3);
      const sampleCartesians: unknown[] = [];
      const sampleStride = Math.max(1, Math.floor(mesh.vertices.length / 16));
      let sumLat = 0;
      let sumLon = 0;
      for (let i = 0; i < mesh.vertices.length; i++) {
        const v = mesh.vertices[i];
        const lon = wrapLongitudeDeg(v.lonDeg);
        sumLat += v.latDeg;
        sumLon += lon;
        const sample = sampleClimbingElevations(v.latDeg, lon);
        const climbElev = resolveLodClimbElevMeters(sample, camHeight);
        const cart = Cesium.Cartesian3.fromDegrees(
          lon,
          v.latDeg,
          climbElev * exag + fillClearance,
          marsEllipsoid
        );
        positions[i * 3] = cart.x;
        positions[i * 3 + 1] = cart.y;
        positions[i * 3 + 2] = cart.z;
        if (i % sampleStride === 0) {
          sampleCartesians.push(cart);
        }
      }
      if (mesh.vertices.length > 0) {
        const cLat = sumLat / mesh.vertices.length;
        const cLon = wrapLongitudeDeg(sumLon / mesh.vertices.length);
        sampleCartesians.push(
          getExaggeratedSurfacePosition(cLat, cLon, sampleElevationAt(cLon, cLat), fillClearance)
        );
      }
      sr.fillSampleCartesians = sampleCartesians;

      const indices = new Uint16Array(mesh.triangles.length * 3);
      for (let i = 0; i < mesh.triangles.length; i++) {
        const tri = mesh.triangles[i];
        indices[i * 3] = tri[0];
        indices[i * 3 + 1] = tri[1];
        indices[i * 3 + 2] = tri[2];
      }

      const buildMeshGeometry = () =>
        new Cesium.Geometry({
          attributes: {
            position: new Cesium.GeometryAttribute({
              componentDatatype: Cesium.ComponentDatatype.DOUBLE,
              componentsPerAttribute: 3,
              values: positions.slice(),
            }),
          },
          indices: indices.slice(),
          primitiveType: Cesium.PrimitiveType.TRIANGLES,
          boundingSphere: Cesium.BoundingSphere.fromVertices(positions),
        });

      const primaryPrimitive = new Cesium.Primitive({
        geometryInstances: new Cesium.GeometryInstance({
          geometry: buildMeshGeometry(),
          attributes: {
            color: Cesium.ColorGeometryInstanceAttribute.fromColor(sitePolyColor.withAlpha(0.16)),
          },
        }),
        appearance: new Cesium.PerInstanceColorAppearance({
          flat: true,
          translucent: true,
          closed: false,
          renderState: {
            depthTest: { enabled: true },
            depthMask: false,
            cull: { enabled: false },
          },
        }),
        asynchronous: false,
      });

      const depthFailPrimitive = new Cesium.Primitive({
        geometryInstances: new Cesium.GeometryInstance({
          geometry: buildMeshGeometry(),
          attributes: {
            color: Cesium.ColorGeometryInstanceAttribute.fromColor(sitePolyColor.withAlpha(0.14)),
          },
        }),
        appearance: new Cesium.PerInstanceColorAppearance({
          flat: true,
          translucent: true,
          closed: false,
          renderState: {
            depthTest: { enabled: false },
            depthMask: false,
            cull: { enabled: false },
          },
        }),
        asynchronous: false,
      });

      viewer.scene.primitives.add(depthFailPrimitive);
      viewer.scene.primitives.add(primaryPrimitive);
      sr.fillDepthFailPrimitive = depthFailPrimitive;
      sr.fillPrimitive = primaryPrimitive;
      sr.builtDetailLevel = detailLevel;
    };

    sr.startDotEntity = viewer.entities.add({
      id: '__site-poly-start',
      show: false,
      position: new Cesium.CallbackProperty(() => {
        const first = sr.vertices[0];
        if (!first) return Cesium.Cartesian3.fromDegrees(0, 0, 0, marsEllipsoid);
        const camHeight = getCameraHeightMeters();
        const clearance = Math.max(0.5, Math.min(8, camHeight * 0.00004));
        return getExaggeratedSurfacePosition(
          first.latDeg,
          first.lonDeg,
          first.pickedElevMeters ?? first.elevMeters,
          clearance
        );
      }, false),
      point: {
        pixelSize: 8,
        color: sitePolyColor,
        outlineColor: Cesium.Color.BLACK,
        outlineWidth: 1.5,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    sr.outlineEntity = viewer.entities.add({
      id: '__site-poly-outline',
      show: false,
      polyline: {
        positions: new Cesium.CallbackProperty(() => {
          if (sr.ringSamples.length < 2) return [];
          const camHeight = getCameraHeightMeters();
          const clearance = Math.max(0.5, Math.min(8, camHeight * 0.00004));
          const exag = viewer.scene.verticalExaggeration;
          return sr.ringSamples.map((s) =>
            Cesium.Cartesian3.fromDegrees(
              s.lonDeg,
              s.latDeg,
              (s.pickedElevMeters ?? resolveLodClimbElevMeters(s, camHeight)) * exag + clearance,
              marsEllipsoid
            )
          );
        }, false),
        arcType: Cesium.ArcType.NONE,
        width: 2.75,
        material: sitePolyColor.withAlpha(0.95),
        depthFailMaterial: sitePolyColor.withAlpha(0.85),
      },
    });

    const initPose = initialCameraPoseRef.current;
    if (initPose) {
      const clampedAlt = Math.max(MIN_CAMERA_HEIGHT_METERS, Math.min(MAX_CAMERA_HEIGHT_METERS, initPose.altMeters));
      const tiltClamped = Math.max(0, Math.min(80, initPose.tiltDeg));
      const lookAheadMeters = clampedAlt * Math.tan(Cesium.Math.toRadians(tiltClamped));
      const bearingRad = Cesium.Math.toRadians(initPose.headingDeg);
      const metersPerDegLat = (Math.PI * MARS_CONSTANTS.EQUATORIAL_RADIUS) / 180;
      const cosLat = Math.max(0.2, Math.cos(Cesium.Math.toRadians(initPose.latDeg)));
      const camLat = Math.max(-88.5, Math.min(88.5, initPose.latDeg - (lookAheadMeters * Math.cos(bearingRad)) / metersPerDegLat));
      const camLon = initPose.lonDeg - (lookAheadMeters * Math.sin(bearingRad)) / (metersPerDegLat * cosLat);
      const camGround = sampleBestElevationMeters(camLat, camLon) * viewer.scene.verticalExaggeration;
      viewer.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(
          camLon,
          camLat,
          camGround + clampedAlt * Math.cos(Cesium.Math.toRadians(tiltClamped * 0.4)),
          marsEllipsoid
        ),
        orientation: {
          heading: Cesium.Math.toRadians(initPose.headingDeg),
          pitch: Cesium.Math.toRadians(tiltClamped - 90),
          roll: 0,
        },
      });
    } else {
      viewer.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(65.0, 12.0, DEFAULT_CAMERA_HEIGHT_METERS, marsEllipsoid),
        orientation: {
          heading: 0,
          pitch: Cesium.Math.toRadians(-90),
          roll: 0,
        },
      });
    }

    const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const computeTerrainGeodesicArc = (
      cartoA: any,
      elevA: number,
      cartoB: any,
      elevB: number,
      segments: number,
      detailLevel: number
    ) => {
      const geodesic = new Cesium.EllipsoidGeodesic(cartoA, cartoB, marsEllipsoid);
      const totalHoriz = geodesic.surfaceDistance;
      const samples: Array<{ latDeg: number; lonDeg: number; elevMeters: number }> = [];
      let surfaceDistanceMeters = 0;

      for (let i = 0; i <= segments; i++) {
        const frac = i / segments;
        const c =
          i === 0
            ? cartoA
            : i === segments
              ? cartoB
              : geodesic.interpolateUsingFraction(frac);
        const latDeg = Cesium.Math.toDegrees(c.latitude);
        const lonDeg = Cesium.Math.toDegrees(c.longitude);
        const elevMeters =
          i === 0
            ? elevA
            : i === segments
              ? elevB
              : sampleElevationAt(lonDeg, latDeg);
        samples.push({ latDeg, lonDeg, elevMeters });

        if (i > 0) {
          const dHoriz = totalHoriz / segments;
          const dElev = elevMeters - samples[i - 1].elevMeters;
          surfaceDistanceMeters += Math.hypot(dHoriz, dElev);
        }
      }
      return { samples, surfaceDistanceMeters };
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const buildVisualClimbingArc = (cartoA: any, cartoB: any, segments: number) => {
      const geodesic = new Cesium.EllipsoidGeodesic(cartoA, cartoB, marsEllipsoid);
      const spanMeters = geodesic.surfaceDistance;
      const samples: Array<{
        latDeg: number;
        lonDeg: number;
        elev0: number;
        elev4: number;
        elev11: number;
      }> = [];
      for (let i = 0; i <= segments; i++) {
        const frac = i / segments;
        const c =
          i === 0
            ? cartoA
            : i === segments
              ? cartoB
              : geodesic.interpolateUsingFraction(frac);
        samples.push(
          sampleClimbingElevations(
            Cesium.Math.toDegrees(c.latitude),
            Cesium.Math.toDegrees(c.longitude)
          )
        );
      }
      return { samples, spanMeters };
    };

    const pickMarsSurfacePoint = (screenPos: unknown) => {
      const ray = viewer.camera.getPickRay(screenPos);
      const terrainCartesian = ray ? viewer.scene.globe.pick(ray, viewer.scene) : undefined;
      const pickedCartesian =
        terrainCartesian ?? viewer.camera.pickEllipsoid(screenPos, marsEllipsoid);
      if (!pickedCartesian) return null;
      const pickedCartographic = marsEllipsoid.cartesianToCartographic(pickedCartesian);
      if (!pickedCartographic) return null;
      const carto = Cesium.Cartographic.fromRadians(
        pickedCartographic.longitude,
        pickedCartographic.latitude,
        0
      );
      const latDeg = Cesium.Math.toDegrees(carto.latitude);
      const lonDeg = Cesium.Math.toDegrees(carto.longitude);
      const elevMeters = sampleElevationAt(lonDeg, latDeg);
      const pickedElevMeters = terrainCartesian
        ? pickedCartographic.height / Math.max(0.001, viewer.scene.verticalExaggeration)
        : elevMeters;
      const cartesian = getExaggeratedSurfacePosition(
        latDeg,
        lonDeg,
        elevMeters,
        getAdaptiveMarkerOffset(40, 0.4)
      );
      return { cartesian, carto, latDeg, lonDeg, elevMeters, pickedElevMeters };
    };

    const MAX_PENCIL_VERTICES = 1200;
    const toCanvasPosFromClient = (clientX: number, clientY: number) => {
      const rect = viewer.scene.canvas.getBoundingClientRect();
      return {
        x: clientX - rect.left,
        y: clientY - rect.top,
      };
    };

    const appendPencilPointAtCanvasPos = (
      pos: { x: number; y: number },
      force = false,
      updateLivePreview = true
    ): boolean => {
      if (!siteAnalysisModeRef.current || !sr.isDrawing) return false;
      if (sr.vertices.length >= MAX_PENCIL_VERTICES) return false;
      const lastPos = sr.lastScreenPos;
      if (lastPos) {
        const dx = pos.x - lastPos.x;
        const dy = pos.y - lastPos.y;
        const minStep = force ? 0.5 : 2.0;
        if (Math.hypot(dx, dy) < minStep) return false;
      }

      const pt = pickMarsSurfacePoint(pos);
      if (!pt) return false;
      lastCursorPositionRef.current = pos;

      const prev = sr.vertices[sr.vertices.length - 1];
      sr.vertices.push({
        latDeg: pt.latDeg,
        lonDeg: pt.lonDeg,
        elevMeters: pt.elevMeters,
        pickedElevMeters: pt.pickedElevMeters,
      });
      sr.lastScreenPos = { x: pos.x, y: pos.y };
      if (prev) {
        let dLon = pt.lonDeg - prev.lonDeg;
        if (dLon > 180) dLon -= 360;
        if (dLon < -180) dLon += 360;
        const degDist = Math.hypot(dLon, pt.latDeg - prev.latDeg);
        const segSteps = Math.max(1, Math.min(12, Math.ceil(degDist / 0.35)));
        appendSegmentRingSamples(
          sr.ringSamples,
          prev.latDeg,
          prev.lonDeg,
          pt.latDeg,
          pt.lonDeg,
          segSteps,
          true,
          prev.pickedElevMeters,
          pt.pickedElevMeters
        );
      } else {
        sr.ringSamples.push({
          ...sampleClimbingElevations(pt.latDeg, pt.lonDeg),
          pickedElevMeters: pt.pickedElevMeters,
        });
      }

      if (updateLivePreview) {
        onCursorTelemetryChangeRef.current({
          latDeg: pt.latDeg,
          lonDeg: pt.lonDeg,
          elevationMeters: pt.elevMeters,
        });
        const metrics = computePolygonMetricsKm(sr.vertices);
        sr.ringSpanMeters = Math.max(100, metrics.perimeterKm * 1000);
        if (sr.outlineEntity) sr.outlineEntity.show = sr.ringSamples.length >= 2;
        onSiteDrawLivePreviewChangeRef.current(
          sr.vertices.length >= 3
            ? {
                pointCount: sr.vertices.length,
                perimeterKm: metrics.perimeterKm,
                areaKm2: metrics.areaKm2,
              }
            : {
                pointCount: sr.vertices.length,
                perimeterKm: 0,
                areaKm2: 0,
              }
        );
      }
      return true;
    };

    const syncPencilLivePreview = () => {
      const lastVert = sr.vertices[sr.vertices.length - 1];
      if (lastVert) {
        onCursorTelemetryChangeRef.current({
          latDeg: lastVert.latDeg,
          lonDeg: lastVert.lonDeg,
          elevationMeters: lastVert.elevMeters,
        });
      }
      const metrics = computePolygonMetricsKm(sr.vertices);
      sr.ringSpanMeters = Math.max(100, metrics.perimeterKm * 1000);
      if (sr.outlineEntity) sr.outlineEntity.show = sr.ringSamples.length >= 2;
      onSiteDrawLivePreviewChangeRef.current(
        sr.vertices.length >= 3
          ? {
              pointCount: sr.vertices.length,
              perimeterKm: metrics.perimeterKm,
              areaKm2: metrics.areaKm2,
            }
          : {
              pointCount: sr.vertices.length,
              perimeterKm: 0,
              areaKm2: 0,
            }
      );
    };

    const handlePencilPointerMove = (e: PointerEvent) => {
      if (!siteAnalysisModeRef.current || !sr.isDrawing) return;
      const coalesced =
        typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      const events = coalesced.length > 0 ? coalesced : [e];
      let addedAny = false;
      for (const ev of events) {
        if (appendPencilPointAtCanvasPos(toCanvasPosFromClient(ev.clientX, ev.clientY), false, false)) {
          addedAny = true;
        }
      }
      if (addedAny) {
        syncPencilLivePreview();
      }
    };

    const finalizePencilStroke = (finalCanvasPos?: { x: number; y: number }) => {
      if (!sr.isDrawing) return;
      if (finalCanvasPos) {
        appendPencilPointAtCanvasPos(finalCanvasPos, true, false);
      }
      sr.isDrawing = false;
      sr.lastScreenPos = null;
      if (sr.startDotEntity) sr.startDotEntity.show = false;
      onSiteDrawingChangeRef.current(false);
      onSiteDrawLivePreviewChangeRef.current(null);

      const metrics = computePolygonMetricsKm(sr.vertices);
      if (sr.vertices.length < 3 || (metrics.areaKm2 < 0.0001 && metrics.perimeterKm < 0.05)) {
        clearSiteSelectionInternal();
        return;
      }

      sr.ringSamples = buildSitePolygonRingSamples(sr.vertices, true);
      sr.ringSpanMeters = Math.max(100, metrics.perimeterKm * 1000);
      const closedVerts = sr.vertices.map(({ latDeg, lonDeg }) => ({ latDeg, lonDeg }));
      rebuildSitePolygonFillPrimitive(closedVerts, getCameraDetailLevel());
      if (sr.outlineEntity) sr.outlineEntity.show = true;
      onSitePolygonCompleteRef.current(closedVerts);
    };

    const handleWindowPointerUp = (e: PointerEvent) => {
      finalizePencilStroke(toCanvasPosFromClient(e.clientX, e.clientY));
    };
    const handleWindowPointerCancel = () => {
      finalizePencilStroke();
    };

    window.addEventListener('pointermove', handlePencilPointerMove);
    window.addEventListener('pointerup', handleWindowPointerUp);
    window.addEventListener('pointercancel', handleWindowPointerCancel);

    // Real-time cursor coordinates + live measure preview + Pencil freehand surface drawing.
    let lastCursorMoveAt = 0;
    handler.setInputAction((movement: { endPosition: { x: number; y: number } }) => {
      lastCursorPositionRef.current = movement.endPosition;

      if (siteAnalysisModeRef.current && sr.isDrawing) {
        appendPencilPointAtCanvasPos(movement.endPosition, false, true);
        return;
      }

      const now = performance.now();
      const inLiveMeasure = measureModeRef.current && ms.pointA && !ms.pointB;
      if (!inLiveMeasure && now - lastCursorMoveAt < CURSOR_PICK_THROTTLE_MS) return;
      lastCursorMoveAt = now;

      const pt = pickMarsSurfacePoint(movement.endPosition);
      if (!pt) {
        onCursorTelemetryChangeRef.current(null);
        if (measureModeRef.current && ms.pointA && !ms.pointB) {
          ms.hoverCartesian = null;
          ms.previewVisualSamples = [];
          ms.previewSpanMeters = 0;
          onMeasureLivePreviewChangeRef.current(null);
        }
        return;
      }

      onCursorTelemetryChangeRef.current({
        latDeg: pt.latDeg,
        lonDeg: pt.lonDeg,
        elevationMeters: pt.elevMeters,
      });

      if (measureModeRef.current && ms.pointA && !ms.pointB) {
        ms.hoverCartesian = pt.cartesian;
        const arc = computeTerrainGeodesicArc(
          ms.pointA.carto,
          ms.pointA.elevMeters,
          pt.carto,
          pt.elevMeters,
          20,
          getCameraDetailLevel()
        );
        const visualArc = buildVisualClimbingArc(ms.pointA.carto, pt.carto, 80);
        ms.previewVisualSamples = visualArc.samples;
        ms.previewSpanMeters = visualArc.spanMeters;
        onMeasureLivePreviewChangeRef.current({
          distanceMeters: arc.surfaceDistanceMeters,
          x: movement.endPosition.x,
          y: movement.endPosition.y,
        });
      }
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);

    // Ensure pressing/tapping anywhere on the Cesium canvas blurs the search input,
    // and start freehand Pencil drawing when Pencil Site Analysis is active.
    handler.setInputAction((press: { position: { x: number; y: number } }) => {
      const searchInput = document.getElementById('searchInput');
      if (searchInput && document.activeElement === searchInput) {
        searchInput.blur();
      }

      if (siteAnalysisModeRef.current) {
        const pt = pickMarsSurfacePoint(press.position);
        if (!pt) return;
        onCursorTelemetryChangeRef.current({
          latDeg: pt.latDeg,
          lonDeg: pt.lonDeg,
          elevationMeters: pt.elevMeters,
        });

        removeSiteFillPrimitive();
        sr.isDrawing = true;
        sr.vertices = [
          {
            latDeg: pt.latDeg,
            lonDeg: pt.lonDeg,
            elevMeters: pt.elevMeters,
            pickedElevMeters: pt.pickedElevMeters,
          },
        ];
        sr.lastScreenPos = { x: press.position.x, y: press.position.y };
        sr.ringSamples = [
          {
            ...sampleClimbingElevations(pt.latDeg, pt.lonDeg),
            pickedElevMeters: pt.pickedElevMeters,
          },
        ];
        sr.ringSpanMeters = 0;
        sr.builtDetailLevel = null;
        if (sr.startDotEntity) sr.startDotEntity.show = true;
        if (sr.outlineEntity) sr.outlineEntity.show = false;
        onSiteDrawingChangeRef.current(true);
        onSiteDrawLivePreviewChangeRef.current({
          pointCount: 1,
          perimeterKm: 0,
          areaKm2: 0,
        });
      }
    }, Cesium.ScreenSpaceEventType.LEFT_DOWN);

    handler.setInputAction((release: { position?: { x: number; y: number } }) => {
      finalizePencilStroke(release?.position);
    }, Cesium.ScreenSpaceEventType.LEFT_UP);

    const resolvePickedTarget = (entityId: string) => {
      if (
        entityId.startsWith('__measure-') ||
        entityId.startsWith('__route-') ||
        entityId.startsWith('__site-poly') ||
        entityId.startsWith('__mars-region-')
      ) return undefined;
      const normalizedId = entityId.replace(/-(spacecraft|rover)$/, '');
      const found =
        MARS_TARGETS.find((t) => t.id === normalizedId) ??
        customPinsRef.current.find((t) => t.id === normalizedId);
      if (!found) return undefined;
      if (found.category === 'satellite' && !showSatellitesRef.current) return undefined;
      if (found.category === 'rover' && !showRoversRef.current) return undefined;
      return found;
    };

    const pickDomLabelTarget = (winPos: { x?: number; y?: number } | unknown): MarsTarget | undefined => {
      const pos = winPos as { x?: number; y?: number } | undefined;
      if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') return undefined;
      const hits = visibleDomLabelHitsRef.current;
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        if (pos.x >= h.left && pos.x <= h.right && pos.y >= h.top && pos.y <= h.bottom) {
          return resolvePickedTarget(h.targetId);
        }
      }
      return undefined;
    };

    const createTerrainRingSamples = (
      centerLatDeg: number,
      centerLonDeg: number,
      radiusKm: number,
      steps = 40
    ) => {
      const angRad = (radiusKm * 1000) / MARS_CONSTANTS.EQUATORIAL_RADIUS;
      const lat0 = (centerLatDeg * Math.PI) / 180;
      const lon0 = (centerLonDeg * Math.PI) / 180;
      const pts: Array<{ latDeg: number; lonDeg: number; elevationMeters: number }> = [];
      for (let i = 0; i <= steps; i++) {
        const brng = (i / steps) * Math.PI * 2;
        const sinLat =
          Math.sin(lat0) * Math.cos(angRad) +
          Math.cos(lat0) * Math.sin(angRad) * Math.cos(brng);
        const lat = Math.asin(Math.max(-1, Math.min(1, sinLat)));
        const lon =
          lon0 +
          Math.atan2(
            Math.sin(brng) * Math.sin(angRad) * Math.cos(lat0),
            Math.cos(angRad) - Math.sin(lat0) * Math.sin(lat)
          );
        const latD = (lat * 180) / Math.PI;
        const lonD = wrapLongitudeDeg((lon * 180) / Math.PI);
        pts.push({
          latDeg: latD,
          lonDeg: lonD,
          elevationMeters: sampleElevationAt(lonD, latD),
        });
      }
      return pts;
    };
    const getTerrainPositions = (
      samples: Array<{ latDeg: number; lonDeg: number; elevationMeters: number }>,
      offsetMeters: number
    ) =>
      samples.map((sample) =>
        getExaggeratedSurfacePosition(
          sample.latDeg,
          sample.lonDeg,
          sample.elevationMeters,
          offsetMeters
        )
      );

    const densifyPathClimbSamples = (
      pts: Array<{ latDeg: number; lonDeg: number }>,
      totalBudget = 160
    ) => {
      if (pts.length === 0) return [];
      if (pts.length === 1) return [sampleClimbingElevations(pts[0].latDeg, pts[0].lonDeg)];
      const samples: Array<{
        latDeg: number;
        lonDeg: number;
        elev0: number;
        elev4: number;
        elev11: number;
      }> = [];
      const segs = pts.length - 1;
      const stepsPerSeg = Math.max(1, Math.min(16, Math.round(totalBudget / Math.max(1, segs))));
      for (let i = 0; i < segs; i++) {
        appendSegmentRingSamples(
          samples,
          pts[i].latDeg,
          pts[i].lonDeg,
          pts[i + 1].latDeg,
          pts[i + 1].lonDeg,
          stepsPerSeg,
          i > 0
        );
      }
      return samples;
    };

    const renderSurvivalRouteOnGlobe = (result: SurvivalRouteResult) => {
      rs.result = result;
      for (const ring of rs.pulseRingEntities) {
        viewer.entities.remove(ring);
      }
      rs.pulseRingEntities = [];
      rs.pulseRings = [];
      rs.directSamples = [];
      rs.optimalSamples = [];

      const spanMeters = Math.max(100, result.directDistanceKm * 1000);
      const optimalSpanMeters = Math.max(100, result.optimalDistanceKm * 1000);

      if (rs.directLineEntity) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const poly = rs.directLineEntity.polyline as any;
        if (poly) {
          const samples = result.directArcPoints.map((pt) => ({
            latDeg: pt.latDeg,
            lonDeg: pt.lonDeg,
            elevationMeters: sampleElevationAt(pt.lonDeg, pt.latDeg),
          }));
          const climbSamples = densifyPathClimbSamples(result.directArcPoints, 120);
          rs.directSamples = samples;
          poly.positions = new Cesium.CallbackProperty(
            () => buildVisualClimbingPositions(climbSamples, spanMeters, 1.0),
            false
          );
        }
        rs.directLineEntity.show = true;
      }

      if (rs.optimalLineEntity) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const poly = rs.optimalLineEntity.polyline as any;
        if (poly) {
          const samples = result.waypoints.map((waypoint) => ({
            latDeg: waypoint.latDeg,
            lonDeg: waypoint.lonDeg,
            elevationMeters: sampleElevationAt(waypoint.lonDeg, waypoint.latDeg),
          }));
          const climbSamples = densifyPathClimbSamples(result.waypoints, 180);
          rs.optimalSamples = samples;
          poly.positions = new Cesium.CallbackProperty(
            () => buildVisualClimbingPositions(climbSamples, optimalSpanMeters, 1.15),
            false
          );
        }
        rs.optimalLineEntity.show = true;
      }

      // Pulsing highlight rings around encountered Rovers (orange) & Satellite Relay corridors (cyan)
      const maxRingDistKm = Math.max(25, result.directDistanceKm * 0.75);
      const roverRingRadiusKm = Math.min(120, Math.max(0.4, result.directDistanceKm * 0.15));
      const satRingRadiusKm = Math.min(85, Math.max(0.4, result.directDistanceKm * 0.12));

      result.roverEncounters.forEach((enc, idx) => {
        if (result.directDistanceKm < 25 && enc.closestKm > maxRingDistKm) return;
        const ringSamples = createTerrainRingSamples(
          enc.target.latitude,
          enc.target.longitude,
          roverRingRadiusKm
        );
        const ringClimbSamples = ringSamples.map((s) => sampleClimbingElevations(s.latDeg, s.lonDeg));
        const ringPerimeterM = Math.max(100, 2 * Math.PI * roverRingRadiusKm * 1000);
        const baseColor = Cesium.Color.fromCssColorString('#FF6B35');
        const ringEntity = viewer.entities.add({
          id: `__route-pulse-rover-${idx}`,
          polyline: {
            positions: new Cesium.CallbackProperty(
              () => buildVisualClimbingPositions(ringClimbSamples, ringPerimeterM, 1.15),
              false
            ),
            width: 3,
            arcType: Cesium.ArcType.NONE,
            material: new Cesium.ColorMaterialProperty(
              new Cesium.CallbackProperty(
                () =>
                  baseColor.withAlpha(
                    0.32 + 0.63 * (0.5 + 0.5 * Math.sin(performance.now() * 0.0055 + idx))
                  ),
                false
              )
            ),
            depthFailMaterial: new Cesium.ColorMaterialProperty(
              new Cesium.CallbackProperty(
                () =>
                  baseColor.withAlpha(
                    0.26 + 0.50 * (0.5 + 0.5 * Math.sin(performance.now() * 0.0055 + idx))
                  ),
                false
              )
            ),
          },
        });
        rs.pulseRingEntities.push(ringEntity);
        rs.pulseRings.push({ entity: ringEntity, samples: ringSamples });
      });

      result.orbiterEncounters.forEach((sat, idx) => {
        if (result.directDistanceKm < 25 && sat.closestKm > maxRingDistKm) return;
        const ringSamples = createTerrainRingSamples(
          sat.crossLatDeg,
          sat.crossLonDeg,
          satRingRadiusKm
        );
        const ringClimbSamples = ringSamples.map((s) => sampleClimbingElevations(s.latDeg, s.lonDeg));
        const ringPerimeterM = Math.max(100, 2 * Math.PI * satRingRadiusKm * 1000);
        const baseColor = Cesium.Color.fromCssColorString('#22D3EE');
        const ringEntity = viewer.entities.add({
          id: `__route-pulse-sat-${idx}`,
          polyline: {
            positions: new Cesium.CallbackProperty(
              () => buildVisualClimbingPositions(ringClimbSamples, ringPerimeterM, 1.15),
              false
            ),
            width: 2.5,
            arcType: Cesium.ArcType.NONE,
            material: new Cesium.ColorMaterialProperty(
              new Cesium.CallbackProperty(
                () =>
                  baseColor.withAlpha(
                    0.28 + 0.58 * (0.5 + 0.5 * Math.sin(performance.now() * 0.0045 + idx + 1.4))
                  ),
                false
              )
            ),
            depthFailMaterial: new Cesium.ColorMaterialProperty(
              new Cesium.CallbackProperty(
                () =>
                  baseColor.withAlpha(
                    0.24 + 0.46 * (0.5 + 0.5 * Math.sin(performance.now() * 0.0045 + idx + 1.4))
                  ),
                false
              )
            ),
          },
        });
        rs.pulseRingEntities.push(ringEntity);
        rs.pulseRings.push({ entity: ringEntity, samples: ringSamples });
      });
    };

    handler.setInputAction((click: { position: { x: number; y: number } }) => {
      const searchInput = document.getElementById('searchInput');
      if (searchInput && document.activeElement === searchInput) {
        searchInput.blur();
      }

      // Drop Temporary Pin Mode Click Handling
      if (dropPinModeRef.current) {
        const pt = pickMarsSurfacePoint(click.position);
        if (!pt) return;
        onCursorTelemetryChangeRef.current({
          latDeg: pt.latDeg,
          lonDeg: pt.lonDeg,
          elevationMeters: pt.elevMeters,
        });
        onDropPinPointRef.current({
          latDeg: pt.latDeg,
          lonDeg: pt.lonDeg,
          elevMeters: pt.elevMeters,
        });
        return;
      }

      // Pencil Freehand Site Analysis handles drawing on pointer down/move/up
      if (siteAnalysisModeRef.current) {
        return;
      }

      // Optimal Survival Route Pathfinder Click Handling (Globe surface OR existing pins)
      if (routeModeRef.current) {
        let pickedEndpoint: RouteEndpoint | null = null;
        const pickedObj = viewer.scene.pick(click.position);
        const matchedPin =
          (pickedObj?.id ? resolvePickedTarget(pickedObj.id.id) : undefined) ??
          pickDomLabelTarget(click.position);
        if (matchedPin && matchedPin.category !== 'satellite') {
          pickedEndpoint = {
            latDeg: matchedPin.latitude,
            lonDeg: matchedPin.longitude,
            elevMeters: sampleElevationAt(matchedPin.longitude, matchedPin.latitude),
            label: matchedPin.shortName,
          };
        }

        if (!pickedEndpoint) {
          const surfacePt = pickMarsSurfacePoint(click.position);
          if (!surfacePt) return;
          pickedEndpoint = {
            latDeg: surfacePt.latDeg,
            lonDeg: surfacePt.lonDeg,
            elevMeters: surfacePt.elevMeters,
          };
        }

        onCursorTelemetryChangeRef.current({
          latDeg: pickedEndpoint.latDeg,
          lonDeg: pickedEndpoint.lonDeg,
          elevationMeters: pickedEndpoint.elevMeters,
        });

        if (!rs.start || rs.hasResult) {
          // 1st click or fresh Start after a completed route
          for (const ring of rs.pulseRingEntities) {
            viewer.entities.remove(ring);
          }
          rs.pulseRingEntities = [];
          rs.start = pickedEndpoint;
          rs.destination = null;
          rs.result = null;
          rs.hasResult = false;
          if (rs.startEntity) {
            rs.startEntity.show = true;
          }
          if (rs.destEntity) rs.destEntity.show = false;
          if (rs.optimalLineEntity) rs.optimalLineEntity.show = false;
          if (rs.directLineEntity) rs.directLineEntity.show = false;
          onRouteStartChangeRef.current(pickedEndpoint);
          onRouteResultChangeRef.current(null);
        } else {
          // 2nd click: set Destination and run A* multi-objective survival solver
          rs.destination = pickedEndpoint;
          if (rs.destEntity) {
            rs.destEntity.show = true;
          }
          const result = computeOptimalSurvivalRoute(
            rs.start,
            pickedEndpoint,
            loadedTemperatureLsRef.current ?? 0
          );
          rs.hasResult = true;
          renderSurvivalRouteOnGlobe(result);
          onRouteResultChangeRef.current(result);
        }
        return;
      }

      // Measure Mode Click Handling (Point A -> Point B -> 3rd click starts fresh)
      if (measureModeRef.current) {
        const pt = pickMarsSurfacePoint(click.position);
        if (!pt) return;

        onCursorTelemetryChangeRef.current({
          latDeg: pt.latDeg,
          lonDeg: pt.lonDeg,
          elevationMeters: pt.elevMeters,
        });

        if (!ms.pointA || ms.pointB) {
          // 1st click or 3rd click: place fresh Point A
          ms.pointA = {
            ...pt,
            visualSample: sampleClimbingElevations(pt.latDeg, pt.lonDeg),
          };
          ms.pointB = null;
          ms.hoverCartesian = pt.cartesian;
          ms.previewVisualSamples = [];
          ms.previewSpanMeters = 0;
          ms.lockedVisualSamples = [];
          ms.lockedSpanMeters = 0;
          if (ms.pointAEntity) {
            ms.pointAEntity.show = true;
          }
          if (ms.pointBEntity) ms.pointBEntity.show = false;
          if (ms.lockedLineEntity) ms.lockedLineEntity.show = false;
          if (ms.previewLineEntity) ms.previewLineEntity.show = true;
          onMeasureHasPointAChangeRef.current(true);
          onMeasureResultChangeRef.current(null);
          onMeasureLivePreviewChangeRef.current({
            distanceMeters: 0,
            x: click.position.x,
            y: click.position.y,
          });
        } else {
          // 2nd click: place Point B & lock terrain-climbing 3D geodesic line (without altering true surfaceDistanceMeters)
          ms.pointB = {
            ...pt,
            visualSample: sampleClimbingElevations(pt.latDeg, pt.lonDeg),
          };
          ms.hoverCartesian = null;
          const arc = computeTerrainGeodesicArc(
            ms.pointA.carto,
            ms.pointA.elevMeters,
            pt.carto,
            pt.elevMeters,
            48,
            getCameraDetailLevel()
          );
          const lockedVisualSegments = Math.max(
            96,
            Math.min(220, Math.ceil(arc.surfaceDistanceMeters / 6000))
          );
          const visualArc = buildVisualClimbingArc(
            ms.pointA.carto,
            pt.carto,
            lockedVisualSegments
          );
          ms.previewVisualSamples = [];
          ms.previewSpanMeters = 0;
          ms.lockedVisualSamples = visualArc.samples;
          ms.lockedSpanMeters = visualArc.spanMeters;
          if (ms.pointBEntity) {
            ms.pointBEntity.show = true;
          }
          if (ms.previewLineEntity) ms.previewLineEntity.show = false;
          if (ms.lockedLineEntity) {
            ms.lockedLineEntity.show = true;
          }

          onMeasureLivePreviewChangeRef.current(null);
          onMeasureResultChangeRef.current({
            pointA: {
              latDeg: ms.pointA.latDeg,
              lonDeg: ms.pointA.lonDeg,
              elevMeters: ms.pointA.elevMeters,
            },
            pointB: {
              latDeg: pt.latDeg,
              lonDeg: pt.lonDeg,
              elevMeters: pt.elevMeters,
            },
            surfaceDistanceMeters: arc.surfaceDistanceMeters,
            elevationDeltaMeters: pt.elevMeters - ms.pointA.elevMeters,
          });
        }
        return;
      }

      const tappedPt = pickMarsSurfacePoint(click.position);
      onCursorTelemetryChangeRef.current(
        tappedPt
          ? {
              latDeg: tappedPt.latDeg,
              lonDeg: tappedPt.lonDeg,
              elevationMeters: tappedPt.elevMeters,
            }
          : null
      );

      const picked = viewer.scene.pick(click.position);
      const pickedIsRegion = Boolean(picked?.id?.id?.startsWith('__mars-region-'));
      const matched =
        (picked?.id && !pickedIsRegion ? resolvePickedTarget(picked.id.id) : undefined) ??
        pickDomLabelTarget(click.position);
      if (matched) {
        onSelectTargetRef.current(
          matched.id === selectedTargetIdRef.current ? null : matched
        );
        return;
      }
      if (pickedIsRegion) return;
      onSelectTargetRef.current(null);
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    handler.setInputAction((doubleClick: { position: unknown }) => {
      if (
        measureModeRef.current ||
        routeModeRef.current ||
        dropPinModeRef.current ||
        siteAnalysisModeRef.current
      ) {
        return;
      }
      const picked = viewer.scene.pick(doubleClick.position);
      const matched =
        (picked?.id ? resolvePickedTarget(picked.id.id) : undefined) ??
        pickDomLabelTarget(doubleClick.position);
      if (matched) {
        onSelectTargetRef.current(matched);
        zoomToTargetInternal(matched);
      }
    }, Cesium.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);

    // Scratch vectors for zero-allocation camera-relative Google Earth lighting
    const scratchSubCamNormal = new Cesium.Cartesian3();
    const scratchCamDir = new Cesium.Cartesian3();
    const scratchCamUp = new Cesium.Cartesian3();
    const scratchCamRight = new Cesium.Cartesian3();
    const scratchLightDir = new Cesium.Cartesian3();
    const scratchAtmosphereCameraNormal = new Cesium.Cartesian3();
    const marsSunDirection = Cesium.Cartesian3.normalize(
      new Cesium.Cartesian3(-0.66, -0.42, -0.623),
      new Cesium.Cartesian3()
    );

    // SunLight has no mutable direction vector; use DirectionalLight so the
    // preUpdate callback can hold the terminator at a constant camera-relative angle.
    viewer.scene.light = new Cesium.DirectionalLight({ direction: marsSunDirection });

    const updateCameraDaylight = () => {
      if (viewer.isDestroyed()) return;

      if (!sunShadowEnabledRef.current) {
        return;
      }

      const sceneLight = viewer.scene.light as { direction?: unknown } | undefined;
      if (!sceneLight?.direction) return;

      if (sunAzimuthDegRef.current !== null) {
        const subPt = marsEllipsoid.scaleToGeodeticSurface(viewer.camera.positionWC);
        if (subPt) {
          const enu = Cesium.Transforms.eastNorthUpToFixedFrame(subPt, marsEllipsoid);
          const azRad = (sunAzimuthDegRef.current * Math.PI) / 180;
          const elRad = (28 * Math.PI) / 180;
          const localDir = new Cesium.Cartesian3(
            -Math.sin(azRad) * Math.cos(elRad),
            -Math.cos(azRad) * Math.cos(elRad),
            -Math.sin(elRad)
          );
          const worldDir = Cesium.Matrix4.multiplyByPointAsVector(enu, localDir, new Cesium.Cartesian3());
          if (Cesium.Cartesian3.magnitudeSquared(worldDir) > 1e-8) {
            Cesium.Cartesian3.normalize(worldDir, worldDir);
            Cesium.Cartesian3.clone(worldDir, sceneLight.direction);
          }
          return;
        }
      }

      const camPos = viewer.camera.positionWC;
      const camDir = viewer.camera.directionWC;
      const camUpRaw = (viewer.camera as any).upWC ?? (viewer.camera as any).up;
      if (
        !camPos ||
        !camDir ||
        !camUpRaw ||
        Cesium.Cartesian3.magnitudeSquared(camPos) <= 1e-8 ||
        Cesium.Cartesian3.magnitudeSquared(camDir) <= 1e-8 ||
        Cesium.Cartesian3.magnitudeSquared(camUpRaw) <= 1e-8
      ) {
        return;
      }

      Cesium.Cartesian3.normalize(camPos, scratchSubCamNormal);
      Cesium.Cartesian3.normalize(camDir, scratchCamDir);
      Cesium.Cartesian3.normalize(camUpRaw, scratchCamUp);
      Cesium.Cartesian3.cross(scratchCamDir, scratchCamUp, scratchCamRight);
      if (Cesium.Cartesian3.magnitudeSquared(scratchCamRight) > 1e-8) {
        Cesium.Cartesian3.normalize(scratchCamRight, scratchCamRight);
      } else {
        scratchCamRight.x = 0;
        scratchCamRight.y = 0;
        scratchCamRight.z = 0;
      }

      // Match eye-space lightDirEC = (+0.66, +0.42, +0.623) so the shadow origin is pitch black
      // along the dark crescent and fades smoothly into the sunlit Martian hemisphere.
      scratchLightDir.x =
        0.623 * scratchCamDir.x - 0.66 * scratchCamRight.x - 0.42 * scratchCamUp.x;
      scratchLightDir.y =
        0.623 * scratchCamDir.y - 0.66 * scratchCamRight.y - 0.42 * scratchCamUp.y;
      scratchLightDir.z =
        0.623 * scratchCamDir.z - 0.66 * scratchCamRight.z - 0.42 * scratchCamUp.z;

      if (Cesium.Cartesian3.magnitudeSquared(scratchLightDir) > 1e-8) {
        Cesium.Cartesian3.normalize(scratchLightDir, scratchLightDir);
        Cesium.Cartesian3.clone(scratchLightDir, sceneLight.direction);
      }
    };

    updateCameraDaylight();

    const scratchLocalUpWC = new Cesium.Cartesian3();
    const scratchLocalUpEC = new Cesium.Cartesian3();
    const scratchSunVecWC = new Cesium.Cartesian3();
    const scratchSunVecEC = new Cesium.Cartesian3();

    // preUpdate runs right before UniformState updates frame lighting & enforces strict 1 km terrain clearance
    const scratchCenterScreen = new Cesium.Cartesian2();
    const scratchSlantBackVec = new Cesium.Cartesian3();
    const removePreUpdate = viewer.scene.preUpdate.addEventListener(() => {
      const camCarto = marsEllipsoid.cartesianToCartographic(viewer.camera.positionWC);
      if (camCarto && camCarto.height < 50_000) {
        const latDeg = Cesium.Math.toDegrees(camCarto.latitude);
        const lonDeg = Cesium.Math.toDegrees(camCarto.longitude);
        const exag = viewer.scene.verticalExaggeration;
        const minSurfaceHeight = sampleElevationAt(lonDeg, latDeg) * exag + MIN_CAMERA_HEIGHT_METERS;
        if (camCarto.height < minSurfaceHeight) {
          viewer.camera.position = Cesium.Cartesian3.fromRadians(
            camCarto.longitude,
            camCarto.latitude,
            minSurfaceHeight,
            marsEllipsoid
          );
        }

        // Prevent tilted cameras from leaning closer than 1 km along view ray against slopes/cliffs
        const canvasEl = viewer.scene.canvas;
        scratchCenterScreen.x = canvasEl.clientWidth * 0.5;
        scratchCenterScreen.y = canvasEl.clientHeight * 0.5;
        const centerRay = viewer.camera.getPickRay(scratchCenterScreen);
        const centerHit = centerRay ? viewer.scene.globe.pick(centerRay, viewer.scene) : undefined;
        if (centerHit) {
          const slantDist = Cesium.Cartesian3.distance(viewer.camera.positionWC, centerHit);
          if (slantDist < MIN_CAMERA_HEIGHT_METERS) {
            const pushBack = MIN_CAMERA_HEIGHT_METERS - slantDist;
            Cesium.Cartesian3.multiplyByScalar(
              viewer.camera.directionWC,
              -pushBack,
              scratchSlantBackVec
            );
            viewer.camera.position = Cesium.Cartesian3.add(
              viewer.camera.positionWC,
              scratchSlantBackVec,
              new Cesium.Cartesian3()
            );
          }
        }
      }
      updateCameraDaylight();
    });

    // preRender: Horizon/Terrain Occlusion, Satellite/Rover LOD, and Native-DPI DOM Label Overlay
    const scratchWinPos = new Cesium.Cartesian2();
    let lastCloseTerrainOcclusion: boolean | null = null;
    interface DomLabelPoolEntry {
      el: HTMLSpanElement;
      text: string;
      fontSize: string;
      fontWeight: string;
      color: string;
      strokeWidth: string;
      width: number;
      height: number;
      visible: boolean;
      lastSeenFrame: number;
    }
    const domLabelPool = new Map<string, DomLabelPoolEntry>();
    let domLabelFrame = 0;
    const terrainOcclusionCache = new Map<string, boolean>();
    const lastOccCamPos = new Cesium.Cartesian3();
    const lastOccCamDir = new Cesium.Cartesian3();
    let hasOccBaseline = false;
    const scratchOccRayDir = new Cesium.Cartesian3();

    const invEqR = 1 / MARS_CONSTANTS.EQUATORIAL_RADIUS;
    const invPolR = 1 / MARS_CONSTANTS.POLAR_RADIUS;
    // Hemisphere / horizon ray check that remains exact even when camera or surface points
    // are inside negative-elevation MOLA basins (e.g. Hellas -8.2 km, Valles Marineris -7 km, Gale -4.5 km).
    const isPointVisibleAcrossMars = (
      camPos: { x: number; y: number; z: number },
      ptPos: { x: number; y: number; z: number },
      camClearanceM: number
    ): boolean => {
      const cx = camPos.x * invEqR;
      const cy = camPos.y * invEqR;
      const cz = camPos.z * invPolR;
      const px = ptPos.x * invEqR;
      const py = ptPos.y * invEqR;
      const pz = ptPos.z * invPolR;

      const dx = px - cx;
      const dy = py - cy;
      const dz = pz - cz;
      const dMagSq = dx * dx + dy * dy + dz * dz;
      if (dMagSq < 1e-14) return true;

      const t = -(cx * dx + cy * dy + cz * dz) / dMagSq;
      if (t <= 0 || t >= 1) return true;

      const mx = cx + t * dx;
      const my = cy + t * dy;
      const mz = cz + t * dz;
      const midMag = Math.sqrt(mx * mx + my * my + mz * mz);
      const cMag = Math.sqrt(cx * cx + cy * cy + cz * cz);
      const pMag = Math.sqrt(px * px + py * py + pz * pz);
      const bodyMag = Math.min(1.0, cMag, pMag);
      const tolBlend = Cesium.Math.clamp((camClearanceM - 120_000) / 180_000, 0, 1);
      const tol = lerp(0.0055, 0.00018, tolBlend);
      return midMag >= bodyMag - tol;
    };
    const isSampleListVisible = (
      camPos: { x: number; y: number; z: number },
      camClearanceM: number,
      samples: Array<{ latDeg: number; lonDeg: number; elevationMeters?: number; elevMeters?: number }>
    ): boolean => {
      if (samples.length === 0) return false;
      const step = samples.length > 24 ? Math.max(1, Math.floor(samples.length / 20)) : 1;
      for (let i = 0; i < samples.length; i += step) {
        const s = samples[i];
        const elev = s.elevationMeters ?? s.elevMeters ?? sampleElevationAt(s.lonDeg, s.latDeg);
        const pos = getExaggeratedSurfacePosition(s.latDeg, s.lonDeg, elev, 20);
        if (isPointVisibleAcrossMars(camPos, pos, camClearanceM)) return true;
      }
      const last = samples[samples.length - 1];
      const lastElev = last.elevationMeters ?? last.elevMeters ?? sampleElevationAt(last.lonDeg, last.latDeg);
      return isPointVisibleAcrossMars(
        camPos,
        getExaggeratedSurfacePosition(last.latDeg, last.lonDeg, lastElev, 20),
        camClearanceM
      );
    };

    const removePreRender = viewer.scene.preRender.addEventListener(() => {
      if (viewer.isDestroyed()) return;

      const camPosWC = viewer.camera.positionWC as { x: number; y: number; z: number };
      const camClearanceM = getCameraHeightMeters();
      const closeTerrainOcclusion = camClearanceM < 200_000;

      if (closeTerrainOcclusion) {
        const camDirWC = viewer.camera.directionWC;
        const occMoved =
          !hasOccBaseline ||
          Cesium.Cartesian3.distance(lastOccCamPos, camPosWC) > 1.5 ||
          Cesium.Cartesian3.distance(lastOccCamDir, camDirWC) > 0.00025;
        if (occMoved) {
          terrainOcclusionCache.clear();
          Cesium.Cartesian3.clone(camPosWC, lastOccCamPos);
          Cesium.Cartesian3.clone(camDirWC, lastOccCamDir);
          hasOccBaseline = true;
        }
      } else if (terrainOcclusionCache.size > 0 || hasOccBaseline) {
        terrainOcclusionCache.clear();
        hasOccBaseline = false;
      }

      if (lastCloseTerrainOcclusion !== closeTerrainOcclusion) {
        lastCloseTerrainOcclusion = closeTerrainOcclusion;
        const nextDepthDist = closeTerrainOcclusion ? 0 : Number.POSITIVE_INFINITY;
        const nextEyeOffset = closeTerrainOcclusion ? zeroEyeOffset : pinEyeOffset;

        for (const target of MARS_TARGETS) {
          if (target.category === 'satellite') continue;
          const pin = pinMap.get(target.id);
          if (!pin) continue;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const bb = pin.billboard as any;
          if (bb) {
            bb.disableDepthTestDistance = nextDepthDist;
            bb.eyeOffset = nextEyeOffset;
          }
        }
        for (const entry of customPinEntitiesRef.current.values()) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const bb = entry.entity.billboard as any;
          if (bb) {
            bb.disableDepthTestDistance = nextDepthDist;
            bb.eyeOffset = closeTerrainOcclusion ? zeroEyeOffset : new Cesium.Cartesian3(0, 0, -5000);
          }
        }
      }

      // 1. Satellite, Rover, and Surface Landmark Pin Horizon Occlusion
      for (const target of MARS_TARGETS) {
        const pin = pinMap.get(target.id);
        if (!pin) continue;

        if (target.category === 'satellite') {
          const spacecraftEntity = spacecraftMap.get(target.id);
          if (!showSatellitesRef.current) {
            pin.show = false;
            if (spacecraftEntity) spacecraftEntity.show = false;
            continue;
          }
          const satPosition = pin.position?.getValue
            ? (pin.position.getValue(viewer.clock.currentTime) as { x: number; y: number; z: number } | undefined)
            : undefined;
          if (satPosition) {
            const isFront = isPointVisibleAcrossMars(camPosWC, satPosition, camClearanceM);
            const distMeters = Cesium.Cartesian3.distance(camPosWC, satPosition);
            const isCloseUp = distMeters <= 120000;

            pin.show = isFront;

            if (spacecraftEntity) {
              if (isFront && isCloseUp) {
                attachLazy3DModel(spacecraftEntity, getSatelliteModelSpec(target.id));
              }
              spacecraftEntity.show = isFront && isCloseUp;
            }

            if (satCloseState.get(target.id) !== isCloseUp) {
              satCloseState.set(target.id, isCloseUp);
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const badgeBillboard = pin.billboard as any;
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const badgeLabel = pin.label as any;
              if (badgeBillboard) {
                badgeBillboard.show = !isCloseUp;
              }
              if (badgeLabel) {
                badgeLabel.pixelOffset = isCloseUp ? closeLabelOffset : farLabelOffset;
                badgeLabel.scale = 1.0;
              }
            }
          }
        } else if (target.category === 'rover') {
          const roverModelEntity = roverMap.get(target.id);
          if (!showRoversRef.current) {
            pin.show = false;
            if (roverModelEntity) roverModelEntity.show = false;
            continue;
          }
          const roverPositionProperty = roverPositions.get(target.id) as any;
          const roverPosition = roverPositionProperty?.getValue(viewer.clock.currentTime);
          if (roverPosition) {
            const isFront = isPointVisibleAcrossMars(camPosWC, roverPosition, camClearanceM);
            const distMeters = Cesium.Cartesian3.distance(camPosWC, roverPosition);
            const isCloseUp = distMeters <= 35000;
            const isPrimaryOrSelected =
              PRIMARY_GLOBAL_ROVER_IDS.has(target.id) || selectedTargetIdRef.current === target.id;

            pin.show =
              isFront && (isPrimaryOrSelected || distMeters <= SURFACE_SECONDARY_PIN_MAX_DIST_METERS);

            if (roverModelEntity) {
              if (isFront && isCloseUp) {
                attachLazy3DModel(roverModelEntity, getRoverModelSpec(target.id));
              }
              roverModelEntity.show = isFront && isCloseUp;
            }

            if (roverCloseState.get(target.id) !== isCloseUp) {
              roverCloseState.set(target.id, isCloseUp);
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const badgeBillboard = pin.billboard as any;
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const badgeLabel = pin.label as any;
              if (badgeBillboard) {
                badgeBillboard.show = !isCloseUp;
              }
              if (badgeLabel) {
                badgeLabel.verticalOrigin = isCloseUp
                  ? Cesium.VerticalOrigin.TOP
                  : Cesium.VerticalOrigin.BOTTOM;
                badgeLabel.pixelOffset = isCloseUp ? roverCloseLabelOffset : farLabelOffset;
                badgeLabel.scale = 1.0;
              }
            }
          }
        } else {
          const surfacePositionProperty = surfaceHorizonPoints.get(target.id) as any;
          const surfacePoint = surfacePositionProperty?.getValue(viewer.clock.currentTime);
          if (surfacePoint) {
            const isFront = isPointVisibleAcrossMars(camPosWC, surfacePoint, camClearanceM);
            if (!isFront) {
              pin.show = false;
            } else {
              const isPrimaryOrSelected =
                PRIMARY_GLOBAL_LANDMARK_IDS.has(target.id) ||
                selectedTargetIdRef.current === target.id;
              if (isPrimaryOrSelected) {
                pin.show = true;
              } else {
                const distMeters = Cesium.Cartesian3.distance(
                  camPosWC,
                  surfacePoint
                );
                pin.show = distMeters <= SURFACE_SECONDARY_PIN_MAX_DIST_METERS;
              }
            }
          }
        }
      }

      for (const entry of customPinEntitiesRef.current.values()) {
        const pos = entry.horizonPos?.getValue
          ? entry.horizonPos.getValue(viewer.clock.currentTime)
          : undefined;
        entry.entity.show = pos ? isPointVisibleAcrossMars(camPosWC, pos, camClearanceM) : false;
      }

      // 2. Horizon-occlude ALL paths, routes, pulse rings, measurement lines, Pencil shapes & landmark outlines
      if (ms.pointAEntity) {
        ms.pointAEntity.show = ms.pointA
          ? isPointVisibleAcrossMars(
              camPosWC,
              getExaggeratedSurfacePosition(ms.pointA.latDeg, ms.pointA.lonDeg, ms.pointA.elevMeters, 20),
              camClearanceM
            )
          : false;
      }
      if (ms.pointBEntity) {
        ms.pointBEntity.show = ms.pointB
          ? isPointVisibleAcrossMars(
              camPosWC,
              getExaggeratedSurfacePosition(ms.pointB.latDeg, ms.pointB.lonDeg, ms.pointB.elevMeters, 20),
              camClearanceM
            )
          : false;
      }
      if (ms.previewLineEntity) {
        ms.previewLineEntity.show =
          ms.previewVisualSamples.length >= 2 &&
          isSampleListVisible(camPosWC, camClearanceM, ms.previewVisualSamples);
      }
      if (ms.lockedLineEntity) {
        ms.lockedLineEntity.show =
          ms.lockedVisualSamples.length >= 2 &&
          isSampleListVisible(camPosWC, camClearanceM, ms.lockedVisualSamples);
      }

      if (rs.startEntity) {
        rs.startEntity.show = rs.start
          ? isPointVisibleAcrossMars(
              camPosWC,
              getExaggeratedSurfacePosition(rs.start.latDeg, rs.start.lonDeg, rs.start.elevMeters, 20),
              camClearanceM
            )
          : false;
      }
      if (rs.destEntity) {
        rs.destEntity.show = rs.destination
          ? isPointVisibleAcrossMars(
              camPosWC,
              getExaggeratedSurfacePosition(
                rs.destination.latDeg,
                rs.destination.lonDeg,
                rs.destination.elevMeters,
                20
              ),
              camClearanceM
            )
          : false;
      }
      if (rs.directLineEntity) {
        rs.directLineEntity.show =
          rs.hasResult &&
          rs.directSamples.length >= 2 &&
          isSampleListVisible(camPosWC, camClearanceM, rs.directSamples);
      }
      if (rs.optimalLineEntity) {
        rs.optimalLineEntity.show =
          rs.hasResult &&
          rs.optimalSamples.length >= 2 &&
          isSampleListVisible(camPosWC, camClearanceM, rs.optimalSamples);
      }
      for (const ringEntry of rs.pulseRings) {
        ringEntry.entity.show = isSampleListVisible(camPosWC, camClearanceM, ringEntry.samples);
      }

      if (sr.startDotEntity) {
        const first = sr.vertices[0];
        sr.startDotEntity.show =
          sr.isDrawing && first
            ? isPointVisibleAcrossMars(
                camPosWC,
                getExaggeratedSurfacePosition(first.latDeg, first.lonDeg, first.elevMeters, 20),
                camClearanceM
              )
            : false;
      }
      if (sr.outlineEntity) {
        sr.outlineEntity.show =
          sr.ringSamples.length >= 2 && isSampleListVisible(camPosWC, camClearanceM, sr.ringSamples);
      }
      if (sr.fillPrimitive || sr.fillDepthFailPrimitive) {
        let fillVisible = !sr.isDrawing && sr.fillSampleCartesians.length > 0;
        if (fillVisible) {
          let anyFront = false;
          for (const cart of sr.fillSampleCartesians) {
            if (isPointVisibleAcrossMars(camPosWC, cart as { x: number; y: number; z: number }, camClearanceM)) {
              anyFront = true;
              break;
            }
          }
          fillVisible = anyFront;
        }
        if (sr.fillPrimitive) {
          (sr.fillPrimitive as { show: boolean }).show = fillVisible;
        }
        if (sr.fillDepthFailPrimitive) {
          (sr.fillDepthFailPrimitive as { show: boolean }).show = fillVisible;
        }
      }

      if (selectedRegionEntityRef.current) {
        const regionSamples = selectedRegionSamplesRef.current;
        if (regionSamples.length > 0) {
          let regionVisible = false;
          const stride = Math.max(1, Math.floor(regionSamples.length / 16));
          for (let i = 0; i < regionSamples.length; i += stride) {
            if (
              isPointVisibleAcrossMars(
                camPosWC,
                regionSamples[i] as { x: number; y: number; z: number },
                camClearanceM
              )
            ) {
              regionVisible = true;
              break;
            }
          }
          selectedRegionEntityRef.current.show = regionVisible;
        }
      }

      // 3. Native-DPI DOM Label Overlay + Anti-Overlap Pass (eliminates WebGL SDF atlas blur at all altitudes)
      const overlayEl = labelOverlayRef.current;
      if (!overlayEl) return;
      domLabelFrame += 1;

      const canvasW = viewer.scene.canvas.clientWidth;
      const canvasH = viewer.scene.canvas.clientHeight;
      interface DomLabelCandidate {
        id: string;
        targetId?: string;
        entry: DomLabelPoolEntry;
        tx: number;
        ty: number;
        left: number;
        right: number;
        top: number;
        bottom: number;
        priority: number;
        distMeters: number;
      }
      const candidates: DomLabelCandidate[] = [];

      const isTerrainOccluded = (
        cacheKey: string,
        pos: { x: number; y: number; z: number },
        distMeters: number
      ): boolean => {
        if (!closeTerrainOcclusion || typeof Cesium.Ray !== 'function') return false;
        const cached = terrainOcclusionCache.get(cacheKey);
        if (cached !== undefined) return cached;
        Cesium.Cartesian3.subtract(pos, camPosWC, scratchOccRayDir);
        if (Cesium.Cartesian3.magnitudeSquared(scratchOccRayDir) < 1e-6) {
          terrainOcclusionCache.set(cacheKey, false);
          return false;
        }
        Cesium.Cartesian3.normalize(scratchOccRayDir, scratchOccRayDir);
        const ray = new Cesium.Ray(camPosWC, scratchOccRayDir);
        const hit = viewer.scene.globe.pick(ray, viewer.scene);
        if (!hit) {
          terrainOcclusionCache.set(cacheKey, false);
          return false;
        }
        const hitDist = Cesium.Cartesian3.distance(camPosWC, hit);
        const occluded = hitDist + Math.max(250, distMeters * 0.035) < distMeters;
        terrainOcclusionCache.set(cacheKey, occluded);
        return occluded;
      };

      const ensureDomLabelEntry = (
        id: string,
        textStr: string,
        fontSize: string,
        fontWeight: string,
        color: string,
        strokeWidth: string
      ): DomLabelPoolEntry => {
        let entry = domLabelPool.get(id);
        if (!entry) {
          const el = document.createElement('span');
          el.className = 'absolute left-0 top-0 whitespace-nowrap leading-[1.15]';
          el.style.fontFamily = '"Chakra Petch", sans-serif';
          el.style.paintOrder = 'stroke fill';
          el.style.textShadow = '0 1px 2px rgba(0, 0, 0, 0.85)';
          el.style.letterSpacing = '0.015em';
          el.style.visibility = 'hidden';
          el.style.transform = 'translate3d(-9999px, -9999px, 0)';
          overlayEl.appendChild(el);
          entry = {
            el,
            text: '',
            fontSize: '',
            fontWeight: '',
            color: '',
            strokeWidth: '',
            width: 0,
            height: 0,
            visible: false,
            lastSeenFrame: domLabelFrame,
          };
          domLabelPool.set(id, entry);
        }

        let needsMeasure = entry.width === 0;
        if (entry.fontSize !== fontSize) {
          entry.el.style.fontSize = fontSize;
          entry.fontSize = fontSize;
          needsMeasure = true;
        }
        if (entry.fontWeight !== fontWeight) {
          entry.el.style.fontWeight = fontWeight;
          entry.fontWeight = fontWeight;
          needsMeasure = true;
        }
        if (entry.color !== color) {
          entry.el.style.color = color;
          entry.color = color;
        }
        if (entry.strokeWidth !== strokeWidth) {
          (entry.el.style as CSSStyleDeclaration & { WebkitTextStroke?: string }).WebkitTextStroke =
            `${strokeWidth} rgba(5, 7, 11, 0.94)`;
          entry.strokeWidth = strokeWidth;
        }
        if (entry.text !== textStr) {
          entry.el.textContent = textStr;
          entry.text = textStr;
          needsMeasure = true;
        }
        if (needsMeasure) {
          entry.width = entry.el.offsetWidth || Math.max(36, Math.round(textStr.length * 8.5));
          entry.height = entry.el.offsetHeight || 18;
        }
        entry.lastSeenFrame = domLabelFrame;
        return entry;
      };

      const pushLabelCandidate = (
        entity: CesiumEntity,
        priority: number,
        isPrimary: boolean,
        fallbackText: string,
        opts?: {
          targetId?: string;
          fontSize?: string;
          fontWeight?: string;
          color?: string;
          strokeWidth?: string;
          verticalAlign?: 'bottom' | 'top' | 'center';
          skipTerrainOcclusion?: boolean;
          maxDistanceMeters?: number;
          checkHorizon?: boolean;
        }
      ) => {
        if (!entity.show || !entity.label || !entity.position?.getValue) return;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const lbl = entity.label as any;
        if (lbl.show) lbl.show = false;

        const pos = entity.position.getValue(viewer.clock.currentTime) as
          | { x: number; y: number; z: number }
          | undefined;
        if (!pos) return;
        if (opts?.checkHorizon && !isPointVisibleAcrossMars(camPosWC, pos, camClearanceM)) return;

        const distMeters = Cesium.Cartesian3.distance(camPosWC, pos);
        if (opts?.maxDistanceMeters !== undefined && distMeters > opts.maxDistanceMeters) return;

        const win = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, pos, scratchWinPos);
        if (!win || !Number.isFinite(win.x) || !Number.isFinite(win.y)) return;
        if (win.x < -140 || win.x > canvasW + 140 || win.y < -70 || win.y > canvasH + 70) return;

        if (!opts?.skipTerrainOcclusion && isTerrainOccluded(entity.id, pos, distMeters)) {
          return;
        }

        const liveText =
          typeof lbl.text?.getValue === 'function'
            ? lbl.text.getValue(viewer.clock.currentTime)
            : lbl.text;
        const textStr = typeof liveText === 'string' && liveText.length > 0 ? liveText : fallbackText;

        const entry = ensureDomLabelEntry(
          entity.id,
          textStr,
          opts?.fontSize ?? (isPrimary ? '15px' : '13px'),
          opts?.fontWeight ?? (isPrimary ? '700' : '600'),
          opts?.color ?? '#FFFFFF',
          opts?.strokeWidth ?? (isPrimary ? '3px' : '2.5px')
        );

        const offsetX = lbl.pixelOffset?.x ?? 0;
        const offsetY = lbl.pixelOffset?.y ?? -6;
        const anchorX = win.x + offsetX;
        const anchorY = win.y + offsetY;
        const align =
          opts?.verticalAlign ??
          (lbl.verticalOrigin === Cesium.VerticalOrigin.TOP
            ? 'top'
            : lbl.verticalOrigin === Cesium.VerticalOrigin.CENTER
              ? 'center'
              : 'bottom');

        const tx = Math.round(anchorX - entry.width * 0.5);
        const ty =
          align === 'top'
            ? Math.round(anchorY)
            : align === 'center'
              ? Math.round(anchorY - entry.height * 0.5)
              : Math.round(anchorY - entry.height);

        candidates.push({
          id: entity.id,
          targetId: opts?.targetId,
          entry,
          tx,
          ty,
          left: tx,
          right: tx + entry.width,
          top: ty,
          bottom: ty + entry.height,
          priority,
          distMeters,
        });
      };

      for (const target of MARS_TARGETS) {
        const pin = pinMap.get(target.id);
        if (!pin) continue;
        const meta = pinMeta.get(target.id);
        const isPrimary = meta?.isPrimary ?? false;
        const isSelected = selectedTargetIdRef.current === target.id;
        const priority = isSelected
          ? 1000
          : target.category === 'rover'
            ? isPrimary
              ? 700
              : 350
            : target.category === 'landmark'
              ? isPrimary
                ? 600
                : 200
              : isPrimary
                ? 500
                : 250;
        pushLabelCandidate(pin, priority, isPrimary, meta?.fallbackText ?? target.shortName, {
          targetId: target.id,
          skipTerrainOcclusion: target.category === 'satellite',
        });
      }

      for (const entry of customPinEntitiesRef.current.values()) {
        const isSelected = selectedTargetIdRef.current === entry.entity.id;
        pushLabelCandidate(
          entry.entity,
          isSelected ? 1000 : 800,
          false,
          entry.entity.name ?? 'Pin',
          {
            targetId: entry.entity.id,
            color: '#BAE6FD',
            strokeWidth: '2.5px',
          }
        );
      }

      if (rs.startEntity && rs.startEntity.show) {
        pushLabelCandidate(rs.startEntity, 950, false, 'START', {
          fontSize: '12px',
          fontWeight: '700',
          color: '#6EE7B7',
          strokeWidth: '2.5px',
        });
      }
      if (rs.destEntity && rs.destEntity.show) {
        pushLabelCandidate(rs.destEntity, 950, false, 'DEST', {
          fontSize: '12px',
          fontWeight: '700',
          color: '#67E8F9',
          strokeWidth: '2.5px',
        });
      }

      for (const gridEnt of gridEntitiesRef.current) {
        if (!gridEnt.label || !gridEnt.show) continue;
        pushLabelCandidate(gridEnt, 50, false, gridEnt.id, {
          fontSize: '12px',
          fontWeight: '600',
          color: 'rgba(219, 234, 254, 0.9)',
          strokeWidth: '2.5px',
          verticalAlign: 'center',
          maxDistanceMeters: 14_000_000,
          checkHorizon: true,
        });
      }

      candidates.sort((a, b) => b.priority - a.priority || a.distMeters - b.distMeters);
      const placedBoxes: Array<{ left: number; right: number; top: number; bottom: number }> = [];
      const nextDomHits: Array<{
        targetId: string;
        left: number;
        right: number;
        top: number;
        bottom: number;
      }> = [];
      const padX = 7;
      const padY = 5;

      for (const cand of candidates) {
        let overlaps = false;
        for (let i = 0; i < placedBoxes.length; i++) {
          const box = placedBoxes[i];
          if (
            cand.left - padX < box.right &&
            cand.right + padX > box.left &&
            cand.top - padY < box.bottom &&
            cand.bottom + padY > box.top
          ) {
            overlaps = true;
            break;
          }
        }
        if (!overlaps) {
          cand.entry.el.style.transform = `translate3d(${cand.tx}px, ${cand.ty}px, 0)`;
          if (!cand.entry.visible) {
            cand.entry.el.style.visibility = 'visible';
            cand.entry.visible = true;
          }
          placedBoxes.push({
            left: cand.left,
            right: cand.right,
            top: cand.top,
            bottom: cand.bottom,
          });
          if (cand.targetId) {
            nextDomHits.push({
              targetId: cand.targetId,
              left: cand.left - 4,
              right: cand.right + 4,
              top: cand.top - 2,
              bottom: cand.bottom + 2,
            });
          }
        } else if (cand.entry.visible) {
          cand.entry.el.style.visibility = 'hidden';
          cand.entry.visible = false;
        }
      }

      for (const [id, entry] of domLabelPool.entries()) {
        if (entry.lastSeenFrame !== domLabelFrame) {
          if (entry.visible) {
            entry.el.style.visibility = 'hidden';
            entry.visible = false;
          }
          if (domLabelFrame - entry.lastSeenFrame > 60) {
            entry.el.remove();
            domLabelPool.delete(id);
          }
        }
      }
      visibleDomLabelHitsRef.current = nextDomHits;
    });

    // postRender: Progressive MRO CTX fade, atmospheric limb scale, compass heading, camera scale, and cursor telemetry
    let lastHeading = 0;
    let lastHeadingAt = 0;
    let lastCameraTelemetryAt = 0;

    let lastCursorPickAt = 0;
    let hasCursorCameraBaseline = false;
    let lastGroundScaleAt = 0;
    let sampledMetersPerPixel = 0;
    const lastCursorCameraPosition = new Cesium.Cartesian3();
    const lastCursorCameraDirection = new Cesium.Cartesian3();

    // Adaptive quality: sample real frame rate and drop FXAA if we cannot hold 60 FPS.
    let fpsWindowStart = performance.now();
    let fpsFrameCount = 0;
    let fxaaDisabled = true;

    // Keep the loading screen visible for at least 10s and never hide it before the globe's
    // terrain, map tile images, and skybox have loaded and rendered on screen.
    const LOADING_MIN_MS = 10_000;
    const LOADING_MAX_WAIT_MS = 60_000;
    const REQUIRED_RENDERED_FRAMES_AFTER_LOAD = 4;
    let hasRevealed = false;
    let sawTileQueueActivity = false;
    let lastTileQueueLength = -1;
    let settledRenderedFrames = 0;
    let maxWaitTimerId: number | null = null;

    const reveal = () => {
      if (hasRevealed || viewer.isDestroyed()) return;
      hasRevealed = true;
      if (maxWaitTimerId !== null) {
        window.clearTimeout(maxWaitTimerId);
        maxWaitTimerId = null;
      }
      setIsReady(true);
      onGlobeReady?.(true);
    };

    maxWaitTimerId = window.setTimeout(reveal, LOADING_MAX_WAIT_MS);

    const removeTileProgress = viewer.scene.globe.tileLoadProgressEvent.addEventListener(
      (queuedCount: number) => {
        lastTileQueueLength = queuedCount;
        if (queuedCount > 0) {
          sawTileQueueActivity = true;
          settledRenderedFrames = 0;
          cancelBufferHideTimer();
          if (queuedCount > bufferBurstPeakQueue) {
            bufferBurstPeakQueue = queuedCount;
          }
        }
      }
    );

    const areVisibleMapTilesRendered = (): boolean => {
      if (molaRasterFailed || !molaRasterSettled || !starfieldSettled) return false;
      if (pendingOpticalImages > 0 || pendingTerrainTiles > 0) return false;
      if (!viewer.scene.globe.tilesLoaded) return false;
      if (lastTileQueueLength > 0) return false;
      if (!sawTileQueueActivity && settledOpticalImages === 0 && settledTerrainTiles === 0) {
        return false;
      }

      const surface = (
        viewer.scene.globe as unknown as {
          _surface?: {
            _tilesToRender?: Array<{
              renderable?: boolean;
              data?: {
                imagery?: Array<{
                  loadingImagery?: {
                    state?: number;
                    imageryLayer?: { show?: boolean };
                  };
                  readyImagery?: unknown;
                }>;
              };
            }>;
          };
        }
      )._surface;

      const tilesToRender = surface?._tilesToRender;
      if (Array.isArray(tilesToRender)) {
        if (tilesToRender.length === 0) return false;
        let hasReadyOpticalTexture = false;
        for (const tile of tilesToRender) {
          if (tile.renderable === false) return false;
          const tileImageries = tile.data?.imagery;
          if (!Array.isArray(tileImageries)) continue;
          for (const ti of tileImageries) {
            const loading = ti.loadingImagery;
            if (loading && loading.imageryLayer?.show) {
              const state = loading.state;
              // ImageryState: 0=UNLOADED, 1=TRANSITIONING, 2=RECEIVED, 3=TEXTURE_LOADED, 4=READY, 5=FAILED, 6=INVALID
              if (state !== undefined && state < 4) {
                return false;
              }
            }
            if (ti.readyImagery) {
              hasReadyOpticalTexture = true;
            }
          }
        }
        if (completedOpticalImages > 0 && !hasReadyOpticalTexture) {
          return false;
        }
      }

      return true;
    };

    const removePostRender = viewer.scene.postRender.addEventListener(() => {
      if (viewer.isDestroyed()) return;

      const now = performance.now();

      // Frame-rate sampler: FXAA is a full-screen pass, so shed it when the budget is missed.
      fpsFrameCount += 1;
      if (now - fpsWindowStart >= FPS_SAMPLE_WINDOW_MS) {
        const measuredFps = (fpsFrameCount * 1000) / (now - fpsWindowStart);
        if (measuredFps < FXAA_DISABLE_FPS_THRESHOLD && !fxaaDisabled) {
          fxaaDisabled = true;
          const fxaaStage = viewer.scene.postProcessStages?.fxaa;
          if (fxaaStage) fxaaStage.enabled = false;
        }
        fpsWindowStart = now;
        fpsFrameCount = 0;
      }

      const camCarto = marsEllipsoid.cartesianToCartographic(viewer.camera.positionWC);
      const rawCamHeight = camCarto ? camCarto.height : DEFAULT_CAMERA_HEIGHT_METERS;
      let camClearanceM = Math.max(0, rawCamHeight);
      if (camCarto && rawCamHeight < 450_000) {
        const groundElev = sampleElevationAt(Cesium.Math.toDegrees(camCarto.longitude), Cesium.Math.toDegrees(camCarto.latitude));
        camClearanceM = Math.max(0, rawCamHeight - groundElev);
      }
      camClearanceMetersRef.current = camClearanceM;

      const under400Km = camClearanceM < COLOR_SUBSTITUTION_MAX_ALTITUDE_METERS;
      if (under400Km && mapStyleRef.current === 'optical') {
        void warmVikingGlobalColorAtlas();
      }

      // Tighten heightmap subdivision smoothly below 140 km so the planetary horizon curve & ridgelines are smooth
      const baseSSE = mobileOrTouch
        ? MOBILE_MAXIMUM_SCREEN_SPACE_ERROR
        : DESKTOP_MAXIMUM_SCREEN_SPACE_ERROR;
      const closeSse = mobileOrTouch ? 1.45 : 1.15;
      const closeSseBlend = Cesium.Math.clamp((140_000 - camClearanceM) / 115_000, 0.0, 1.0);
      const targetSSE = lerp(baseSSE, closeSse, closeSseBlend);
      if (Math.abs((viewer.scene.globe.maximumScreenSpaceError ?? baseSSE) - targetSSE) > 0.02) {
        viewer.scene.globe.maximumScreenSpaceError = targetSSE;
      }

      const closeHiriseT = getCloseHiriseMatchProgress(camClearanceM);
      const ctxOpacity = under400Km ? getCtxFadeAlpha(camClearanceM, closeHiriseT) : 0.0;
      const hiriseOpacity = under400Km ? getHiriseFadeAlpha(camClearanceM) : 0.0;
      const surfaceRedT = getSurfaceRedTintProgress(camClearanceM);
      const redTintOpacity = 0.0;
      const activeBase = baseImageryRef.current;
      const isNaturalColor = colorModeRef.current === 'natural-enhanced';
      const activeCompare = compareModeRef.current;
      const activeOverlays = overlaysRef.current;
      const hasDataOverlay =
        activeOverlays.temperature.visible ||
        activeOverlays.radiation.visible ||
        activeOverlays.elevation.visible ||
        activeOverlays.water.visible;
      const isOpticalOrCtxBase = activeBase === 'viking-natural' || activeBase === 'ctx-grayscale';

      if (activeBase === 'viking-natural' || activeOverlays.radiation.visible) {
        applyOpticalColorForAltitude(
          vikingLayerRef.current,
          surfaceRedT,
          closeHiriseT,
          activeBase === 'viking-natural' && !activeOverlays.radiation.visible
        );
        applyCtxColorForAltitude(ctxLayerRef.current, camClearanceM, closeHiriseT);
      }
      if (layerTransitionFrameRef.current === null) {
        const useColorizedCtx = activeBase === 'viking-natural' && isNaturalColor && !activeOverlays.radiation.visible;
        const useRawCtx =
          (activeBase === 'ctx-grayscale' || (activeBase === 'viking-natural' && !isNaturalColor)) &&
          !activeOverlays.radiation.visible;

        if (ctxLayerRef.current) {
          ctxLayerRef.current.alpha = useColorizedCtx ? ctxOpacity : 0.0;
          ctxLayerRef.current.show = under400Km && useColorizedCtx && ctxOpacity > 0.003;
        }
        if (ctxRawLayerRef.current) {
          if (activeCompare === 'ctx-grayscale') {
            ctxRawLayerRef.current.alpha = under400Km ? Math.max(0.9, ctxOpacity) : 0.9;
            ctxRawLayerRef.current.show = true;
          } else {
            const rawAlpha = activeBase === 'ctx-grayscale' ? 0.96 : ctxOpacity;
            ctxRawLayerRef.current.alpha = useRawCtx ? rawAlpha : 0.0;
            ctxRawLayerRef.current.show =
              useRawCtx && (activeBase === 'ctx-grayscale' || (under400Km && rawAlpha > 0.003));
          }
        }
        const showHiriseOptical =
          under400Km && isOpticalOrCtxBase && !activeOverlays.radiation.visible && hiriseOpacity > 0.003;
        for (const hLayer of hiriseLayersRef.current) {
          hLayer.saturation =
            activeBase === 'viking-natural' && isNaturalColor ? OPTICAL_COLOR_FAR.saturation : 0.0;
          hLayer.alpha = showHiriseOptical ? hiriseOpacity : 0.0;
          hLayer.show = showHiriseOptical;
        }
        if (redTintLayerRef.current) {
          redTintLayerRef.current.alpha = redTintOpacity;
          redTintLayerRef.current.show = false;
        }
      }
      const cloudShell = cloudShellPrimitiveRef.current;
      if (cloudShell) {
        const cloudsAllowed =
          activeOverlays.clouds.visible && activeBase === 'viking-natural' && !hasDataOverlay;
        const cloudOpacity = cloudsAllowed
          ? getCloudFadeAlpha(camClearanceM) * cloudModeBlendRef.current
          : 0;
        const showClouds = cloudOpacity > 0.003;
        cloudShell.show = showClouds;
        if (showClouds) {
          const uniforms = cloudShell.appearance?.material?.uniforms;
          if (uniforms) {
            uniforms.u_opacity = cloudOpacity;
            uniforms.u_shadowEnabled =
              sunShadowEnabledRef.current && activeBase === 'viking-natural' && !hasDataOverlay
                ? 1.0
                : 0.0;
          }
        }
      }

      // Horizon whitish haze stays strictly OFF above 2,000 km and increases linearly as camera zooms in
      const linearHazeProgress = Cesium.Math.clamp(
        (ORBITAL_HORIZON_RIM_START_METERS - camClearanceM) /
          (ORBITAL_HORIZON_RIM_START_METERS - ATMOSPHERE_FULL_VISIBLE_METERS),
        0.0,
        1.0
      );

      const atmosphereProgress = Cesium.Math.clamp(
        camClearanceM >= ATMOSPHERE_FADE_OUT_METERS
          ? 0.0
          : camClearanceM <= ATMOSPHERE_FULL_VISIBLE_METERS
            ? 1.0
            : Math.log(ATMOSPHERE_FADE_OUT_METERS / Math.max(1, camClearanceM)) /
              Math.log(ATMOSPHERE_FADE_OUT_METERS / ATMOSPHERE_FULL_VISIBLE_METERS),
        0.0,
        1.0
      );
      const atmT =
        atmosphereProgress *
        atmosphereProgress *
        atmosphereProgress *
        (atmosphereProgress * (atmosphereProgress * 6.0 - 15.0) + 10.0);
      const zenithFillT = Math.pow(atmT, 1.85);

      const isOpticalMode =
        baseImageryRef.current === 'viking-natural' &&
        !overlaysRef.current.temperature.visible &&
        !overlaysRef.current.radiation.visible &&
        !overlaysRef.current.elevation.visible &&
        !overlaysRef.current.water.visible;
      // Keep starfield & sun visible until the sky dome reaches full 100% opacity at zenith (~38 km)
      const skyFullyCovered = camClearanceM <= ATMOSPHERE_FULL_VISIBLE_METERS;
      if (viewer.scene.skyBox) {
        viewer.scene.skyBox.show = !skyFullyCovered;
      }
      if (viewer.scene.sun) {
        viewer.scene.sun.show = !skyFullyCovered;
      }

      let dayScale = 1.0;
      const activeLightDir = (viewer.scene.light as { direction?: unknown } | undefined)?.direction;
      if (sunShadowEnabledRef.current && isOpticalMode && activeLightDir) {
        marsEllipsoid.geodeticSurfaceNormal(viewer.camera.positionWC, scratchLocalUpWC);
        const ndotl = -Cesium.Cartesian3.dot(scratchLocalUpWC, activeLightDir);
        const tTerm = Cesium.Math.clamp((ndotl + 0.22) / 0.56, 0.0, 1.0);
        dayScale = 0.22 + 0.78 * (tTerm * tTerm * (3.0 - 2.0 * tTerm));
      }

      // Smoothly transition backdrop from black space to less-bright dusky rose zenith in lockstep with zenith canopy
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sceneBg = viewer.scene.backgroundColor as any;
      const bgGain = (isOpticalMode ? 0.72 : 0.65) * dayScale * zenithFillT;
      sceneBg.red = 0.31 * bgGain;
      sceneBg.green = 0.22 * bgGain;
      sceneBg.blue = 0.20 * bgGain;
      sceneBg.alpha = 1.0;

      const horizonShell = horizonAtmospherePrimitiveRef.current;
      if (horizonShell) {
        const orbitalOpacity = isOpticalMode ? linearHazeProgress * 0.48 : 0.0;
        const shellOpacity = lerp(orbitalOpacity, 1.0, Math.min(1.0, atmT * 1.15));
        const showShell = shellOpacity > 0.002;
        horizonShell.show = showShell;
        if (showShell) {
          const uniforms = horizonShell.appearance?.material?.uniforms;
          if (uniforms) {
            marsEllipsoid.geodeticSurfaceNormal(viewer.camera.positionWC, scratchLocalUpWC);
            Cesium.Matrix4.multiplyByPointAsVector(
              viewer.camera.viewMatrix,
              scratchLocalUpWC,
              scratchLocalUpEC
            );
            Cesium.Cartesian3.normalize(scratchLocalUpEC, uniforms.u_localUpEC);
            if (activeLightDir) {
              Cesium.Cartesian3.negate(activeLightDir, scratchSunVecWC);
              Cesium.Matrix4.multiplyByPointAsVector(
                viewer.camera.viewMatrix,
                scratchSunVecWC,
                scratchSunVecEC
              );
              Cesium.Cartesian3.normalize(scratchSunVecEC, uniforms.u_sunDirEC);
            }
            const rLocal = MARS_CONSTANTS.EQUATORIAL_RADIUS;
            const rShell = rLocal + ATMOSPHERE_SHELL_ALTITUDE_METERS;
            const rCam = rLocal + Math.max(0, camClearanceM);
            const ratio = rLocal / rCam;
            const horizonAngle = Math.asin(-Math.sqrt(Math.max(0, 1 - ratio * ratio)));
            const orbitalMaxElevRad =
              rCam > rShell
                ? Math.asin(-Math.sqrt(Math.max(0, 1 - (rShell / rCam) * (rShell / rCam)))) -
                  horizonAngle
                : Math.PI * 0.5;
            uniforms.u_horizonCos = -Math.sqrt(Math.max(0, 1 - ratio * ratio));
            uniforms.u_camAltitudeKm = camClearanceM / 1000;
            uniforms.u_atmRiseT = atmT;
            uniforms.u_orbitalMaxElevRad = Math.max(0.04, orbitalMaxElevRad);
            uniforms.u_opacity = shellOpacity;
            uniforms.u_hazeRegulator = 0.55;
            uniforms.u_shadowEnabled =
              sunShadowEnabledRef.current && isOpticalMode ? 1.0 : 0.0;
            uniforms.u_opticalBoost = isOpticalMode ? 1.0 : 0.0;
            uniforms.u_localDayScale = dayScale;
          }
        }
      }

      // Keep Cesium's native SkyAtmosphere and GroundAtmosphere strictly off at all altitudes
      // so no extra outer yellow/olive ring appears in space (e.g. around 170 km).
      const skyAtmosphere = viewer.scene.skyAtmosphere;
      if (skyAtmosphere && skyAtmosphere.show) {
        skyAtmosphere.show = false;
      }
      if (viewer.scene.globe.showGroundAtmosphere) {
        viewer.scene.globe.showGroundAtmosphere = false;
      }
      if (viewer.scene.fog && viewer.scene.fog.enabled) {
        viewer.scene.fog.enabled = false;
      }

      // Distance fog & limb-angle horizon haze (Optical only):
      // Strictly OFF above 2,000 km, ramping linearly with zoom in below 2,000 km
      const horizonFadeStage = horizonSoftenerStageRef.current;
      if (horizonFadeStage) {
        horizonFadeStage.enabled = true;
        if (isOpticalMode && (linearHazeProgress > 0.001 || atmT > 0.001)) {
          horizonFadeStage.uniforms.u_fadeIntensity = linearHazeProgress * 0.84;
          const hSafe = Math.max(10, camClearanceM);
          horizonFadeStage.uniforms.u_horizonDistM = Math.sqrt(
            2 * MARS_CONSTANTS.EQUATORIAL_RADIUS * hSafe + hSafe * hSafe
          );
          horizonFadeStage.uniforms.u_hazeStart = lerp(0.32, 0.09, atmT);
          horizonFadeStage.uniforms.u_atmRiseT = atmT;
          horizonFadeStage.uniforms.u_hazeRegulator = 0.55;
          horizonFadeStage.uniforms.u_shadowEnabled = sunShadowEnabledRef.current ? 1.0 : 0.0;

          const whiteMidR = 0.64;
          const whiteMidG = 0.64;
          const whiteMidB = 0.67;
          const whiteFarR = 0.70;
          const whiteFarG = 0.71;
          const whiteFarB = 0.74;

          const warmMidR = 0.55 * dayScale;
          const warmMidG = 0.44 * dayScale;
          const warmMidB = 0.36 * dayScale;
          const warmFarR = 0.60 * dayScale;
          const warmFarG = 0.49 * dayScale;
          const warmFarB = 0.40 * dayScale;

          const warmBlend = atmT * 0.82;
          horizonFadeStage.uniforms.u_midFadeColor.x = lerp(whiteMidR, warmMidR, warmBlend);
          horizonFadeStage.uniforms.u_midFadeColor.y = lerp(whiteMidG, warmMidG, warmBlend);
          horizonFadeStage.uniforms.u_midFadeColor.z = lerp(whiteMidB, warmMidB, warmBlend);

          horizonFadeStage.uniforms.u_farFadeColor.x = lerp(whiteFarR, warmFarR, warmBlend);
          horizonFadeStage.uniforms.u_farFadeColor.y = lerp(whiteFarG, warmFarG, warmBlend);
          horizonFadeStage.uniforms.u_farFadeColor.z = lerp(whiteFarB, warmFarB, warmBlend);
        } else {
          horizonFadeStage.uniforms.u_fadeIntensity = 0.0;
        }
      }

      // Throttle the compass heading React update to ~10/s instead of every rendered frame.
      const currentHeading = viewer.camera.heading;
      if (
        Math.abs(currentHeading - lastHeading) > 0.003 &&
        now - lastHeadingAt >= HEADING_THROTTLE_MS
      ) {
        lastHeading = currentHeading;
        lastHeadingAt = now;
        onHeadingChangeRef.current(currentHeading);
      }

      if (now - lastCameraTelemetryAt >= 150) {
        lastCameraTelemetryAt = now;
        const cameraPosition = viewer.camera.positionWC;
        const cameraDirection = viewer.camera.directionWC;
        const cameraMoved =
          !hasCursorCameraBaseline ||
          Cesium.Cartesian3.distance(lastCursorCameraPosition, cameraPosition) > 1 ||
          Cesium.Cartesian3.distance(lastCursorCameraDirection, cameraDirection) > 0.0001;
        Cesium.Cartesian3.clone(cameraPosition, lastCursorCameraPosition);
        Cesium.Cartesian3.clone(cameraDirection, lastCursorCameraDirection);
        hasCursorCameraBaseline = true;

        const cameraCarto = marsEllipsoid.cartesianToCartographic(viewer.camera.positionWC);
        if (cameraCarto) {
          const altitudeAboveEllipsoid = Math.max(0, cameraCarto.height);

          const frustum = (viewer.camera as any).frustum;
          const verticalFov = frustum?.fovy ?? frustum?.fov ?? Cesium.Math.toRadians(60);
          const altitudeScaleFallback =
            (2 * altitudeAboveEllipsoid * Math.tan(verticalFov / 2)) /
            Math.max(1, viewer.scene.canvas.clientHeight);

          if (cameraMoved && now - lastGroundScaleAt >= 300) {
            lastGroundScaleAt = now;
            const canvasWidth = viewer.scene.canvas.clientWidth;
            const canvasHeight = viewer.scene.canvas.clientHeight;
            const centerX = canvasWidth / 2;
            const centerY = canvasHeight / 2;
            const leftX = Math.max(0, centerX - 100);
            const rightX = Math.min(canvasWidth, centerX + 100);
            const pickGroundPoint = (x: number) => {
              const windowPosition = new Cesium.Cartesian2(x, centerY);
              const ray = viewer.camera.getPickRay(windowPosition);
              const point = ray
                ? viewer.scene.globe.pick(ray, viewer.scene) ??
                  viewer.camera.pickEllipsoid(windowPosition, marsEllipsoid)
                : viewer.camera.pickEllipsoid(windowPosition, marsEllipsoid);
              const surface = point && marsEllipsoid.cartesianToCartographic(point);
              return surface
                ? Cesium.Cartographic.fromRadians(surface.longitude, surface.latitude, 0)
                : undefined;
            };
            const leftSurface = pickGroundPoint(leftX);
            const rightSurface = pickGroundPoint(rightX);
            if (leftSurface && rightSurface && rightX > leftX) {
              const geodesic = new Cesium.EllipsoidGeodesic(
                leftSurface,
                rightSurface,
                marsEllipsoid
              );
              sampledMetersPerPixel = geodesic.surfaceDistance / (rightX - leftX);
            } else {
              sampledMetersPerPixel = 0;
            }
          }
          const metersPerPixel = sampledMetersPerPixel || altitudeScaleFallback;

          const tiltDeg = Math.max(
            0,
            Math.min(80, 90 + Cesium.Math.toDegrees(viewer.camera.pitch))
          );
          onCameraTelemetryChangeRef.current({
            altitudeAboveEllipsoidMeters: altitudeAboveEllipsoid,
            metersPerPixel,
            tiltDeg,
          });
        }

        const cursorPosition = lastCursorPositionRef.current;
        if (cursorPosition && cameraMoved && now - lastCursorPickAt >= 250) {
          lastCursorPickAt = now;
          const cursorPoint = pickMarsSurfacePoint(cursorPosition);
          onCursorTelemetryChangeRef.current(
            cursorPoint
              ? {
                  latDeg: cursorPoint.latDeg,
                  lonDeg: cursorPoint.lonDeg,
                  elevationMeters: cursorPoint.elevMeters,
                }
              : null
          );
        }

        const currentDetail = getCameraDetailLevel();
        if (!sr.isDrawing && sr.vertices.length >= 3 && sr.builtDetailLevel !== currentDetail) {
          rebuildSitePolygonFillPrimitive(sr.vertices, currentDetail);
        }
      }

      if (!hasRevealed) {
        if (areVisibleMapTilesRendered()) {
          settledRenderedFrames += 1;
        } else {
          settledRenderedFrames = 0;
        }
        const elapsedMs = now - (loadingStartedAtRef.current ?? now);
        if (
          settledRenderedFrames >= REQUIRED_RENDERED_FRAMES_AFTER_LOAD &&
          elapsedMs >= LOADING_MIN_MS
        ) {
          reveal();
        }
      } else {
        const surface = (
          viewer.scene.globe as unknown as {
            _surface?: {
              _tilesToRender?: Array<{
                renderable?: boolean;
                data?: {
                  imagery?: Array<{
                    loadingImagery?: {
                      state?: number;
                      imageryLayer?: { show?: boolean };
                    };
                  }>;
                };
              }>;
            };
          }
        )._surface;

        const tilesToRender = surface?._tilesToRender;
        let visTotal = 0;
        let visReady = 0;
        if (Array.isArray(tilesToRender)) {
          for (const tile of tilesToRender) {
            visTotal += 1;
            let tileDone = tile.renderable !== false;
            if (tileDone && Array.isArray(tile.data?.imagery)) {
              for (const ti of tile.data.imagery) {
                const loading = ti.loadingImagery;
                if (loading && loading.imageryLayer?.show) {
                  const state = loading.state;
                  if (state !== undefined && state < 4) {
                    tileDone = false;
                    break;
                  }
                }
              }
            }
            if (tileDone) visReady += 1;
          }
        }

        const queueLen = Math.max(0, lastTileQueueLength);
        const hasPendingBufferWork =
          pendingTerrainTiles > 0 ||
          pendingTrackedImages > 0 ||
          queueLen > 0 ||
          !viewer.scene.globe.tilesLoaded ||
          (visTotal > 0 && visReady < visTotal);

        if (hasPendingBufferWork) {
          cancelBufferHideTimer();
          bufferIsActive = true;

          let weightedSum = 0;
          let totalWeight = 0;
          if (bufferBurstReqTotal > 0) {
            const reqRatio = Math.min(1, Math.max(0, bufferBurstReqDone / bufferBurstReqTotal));
            weightedSum += reqRatio * 0.45;
            totalWeight += 0.45;
          }
          if (bufferBurstPeakQueue > 0 || queueLen > 0) {
            const queueRatio =
              bufferBurstPeakQueue > 0
                ? 1 - Math.min(1, queueLen / bufferBurstPeakQueue)
                : 0;
            weightedSum += queueRatio * 0.2;
            totalWeight += 0.2;
          }
          if (visTotal > 0) {
            const visRatio = visReady / visTotal;
            weightedSum += visRatio * 0.35;
            totalWeight += 0.35;
          }

          const combinedRatio = totalWeight > 0 ? weightedSum / totalWeight : 0;
          const pct = Math.max(1, Math.min(99, Math.round(combinedRatio * 100)));
          if (pct !== bufferLastPct && (now - bufferLastEmitAt >= 50 || bufferLastPct < 0)) {
            bufferLastPct = pct;
            bufferLastEmitAt = now;
            onRenderProgressChangeRef.current?.(pct);
          }
        } else if (bufferIsActive) {
          bufferIsActive = false;
          bufferBurstReqTotal = 0;
          bufferBurstReqDone = 0;
          bufferBurstPeakQueue = 0;
          bufferLastPct = 100;
          bufferLastEmitAt = now;
          onRenderProgressChangeRef.current?.(100);
          cancelBufferHideTimer();
          bufferHideTimerId = window.setTimeout(() => {
            bufferHideTimerId = null;
            bufferLastPct = -1;
            onRenderProgressChangeRef.current?.(null);
          }, 320);
        }
      }
    });

    const canvas = viewer.scene.canvas;
    const handlePointerLeave = () => {
      lastCursorPositionRef.current = null;
      onCursorTelemetryChangeRef.current(null);
    };
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost. Attempting recovery...');
    };
    const handleContextRestored = () => {
      setWebglError(null);
    };
    const handleContainerWheel = (e: WheelEvent) => {
      cancelCameraOrientationAnimation();
      // Prevent browser tab zoom when pinching on a laptop trackpad (ctrlKey + wheel)
      if (e.ctrlKey && e.cancelable) {
        e.preventDefault();
      }
    };
    container.addEventListener('wheel', handleContainerWheel, { passive: false });
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);
    canvas.addEventListener('pointerleave', handlePointerLeave);

    let rafId = 0;
    let lastFrameTime = performance.now();
    let lastUiSyncTime = 0;

    const tickOrbit = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastFrameTime) / 1000);
      lastFrameTime = now;

      if (telemetryModeRef.current === 'simulation100x') {
        simBoostMsRef.current += dtSec * 99 * 1000;
      }

      // Only recompute live orbiter telemetry while satellites are actually rendered; the
      // simulation boost still advances above so the clock stays continuous when re-shown.
      if (showSatellitesRef.current && now - lastUiSyncTime > 250) {
        lastUiSyncTime = now;
        const effectiveMs = getEffectiveEpochMs();
        const satUpdates: Record<string, LiveSatellitePosition> = {};
        for (const target of MARS_TARGETS) {
          if (target.category === 'satellite' && target.orbit) {
            const liveElem = liveOrbiterElementsRef.current[target.id];
            const pos = computeSatelliteCartesian(target, effectiveMs, liveElem);
            satUpdates[target.id] = {
              latDeg: pos.latDeg,
              lonDeg: pos.lonDeg,
              altKm: pos.altKm,
              velocityKmS: pos.velocityKmS,
              source: liveElem?.source ?? 'utc-keplerian',
            };
          }
        }
        onLiveSatellitesUpdateRef.current(satUpdates);
      }

      rafId = requestAnimationFrame(tickOrbit);
    };
    rafId = requestAnimationFrame(tickOrbit);

    return () => {
      stopContinuousZoomInternal();
      cancelAnimationFrame(rafId);
      if (maxWaitTimerId !== null) {
        window.clearTimeout(maxWaitTimerId);
        maxWaitTimerId = null;
      }
      if (cameraAnimationFrameRef.current !== null) {
        cancelAnimationFrame(cameraAnimationFrameRef.current);
        cameraAnimationFrameRef.current = null;
      }
      removePreUpdate();
      removePreRender();
      removePostRender();
      removeTileProgress();
      removeRenderError?.();
      if (layerTransitionFrameRef.current !== null) {
        window.cancelAnimationFrame(layerTransitionFrameRef.current);
        layerTransitionFrameRef.current = null;
      }
      window.removeEventListener('pointermove', handlePencilPointerMove);
      window.removeEventListener('pointerup', handleWindowPointerUp);
      window.removeEventListener('pointercancel', handleWindowPointerCancel);
      container.removeEventListener('wheel', handleContainerWheel);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
      canvas.removeEventListener('pointerleave', handlePointerLeave);
      handler.destroy();
      unbindVikingErr();
      unbindCtxErr();
      unbindCtxRawErr();
      for (const unbind of unbindHiriseErrs) unbind();
      hiriseLayersRef.current = [];
      unbindShadeErr();
      removeSiteFillPrimitive();
      if (horizonSoftenerStageRef.current && !viewer.isDestroyed()) {
        viewer.scene.postProcessStages?.remove?.(horizonSoftenerStageRef.current);
      }
      horizonSoftenerStageRef.current = null;
      if (cloudShellPrimitiveRef.current && !viewer.isDestroyed()) {
        viewer.scene.primitives.remove(cloudShellPrimitiveRef.current);
      }
      cloudShellPrimitiveRef.current = null;
      if (horizonAtmospherePrimitiveRef.current && !viewer.isDestroyed()) {
        viewer.scene.primitives.remove(horizonAtmospherePrimitiveRef.current);
      }
      horizonAtmospherePrimitiveRef.current = null;
      for (const entry of domLabelPool.values()) {
        entry.el.remove();
      }
      domLabelPool.clear();
      visibleDomLabelHitsRef.current = [];
      if (!viewer.isDestroyed()) {
        viewer.destroy();
      }
      cancelBufferHideTimer();
      trackImageryProviderRequestsRef.current = null;
      viewerRef.current = null;
      rebuildGridRef.current = null;
      onCameraTelemetryChangeRef.current(null);
      onRenderProgressChangeRef.current?.(null);
    };
  }, []);

  // Composable Layer Stack + Split-Screen Compare synchronization.
  // Keeps all imagery layers resident during transitions so textures never pop in/out.
  useEffect(() => {
    if (!isReady) return;
    const Cesium = window.Cesium;
    const viewer = viewerRef.current;
    const marsEllipsoid = marsEllipsoidRef.current;
    const opticalLayer = vikingLayerRef.current;
    const ctxLayer = ctxLayerRef.current;
    const ctxRawLayer = ctxRawLayerRef.current;
    const hiriseLayers = hiriseLayersRef.current;
    const redTintLayer = redTintLayerRef.current;
    const reliefShadeLayer = reliefShadeLayerRef.current;
    const temperatureLayer = temperatureLayerRef.current;
    const radiationLayer = radiationLayerRef.current;
    const elevationLayer = elevationLayerRef.current;
    const waterLayer = waterLayerRef.current;
    if (!viewer || viewer.isDestroyed() || !Cesium) return;

    const SPLIT_NONE = Cesium.ImagerySplitDirection?.NONE ?? 0;
    const SPLIT_LEFT = Cesium.ImagerySplitDirection?.LEFT ?? -1;
    const SPLIT_RIGHT = Cesium.ImagerySplitDirection?.RIGHT ?? 1;
    viewer.scene.splitPosition = Math.max(0.1, Math.min(0.9, compareSplit));

    let camHeight = DEFAULT_CAMERA_HEIGHT_METERS;
    if (marsEllipsoid) {
      const carto = marsEllipsoid.cartesianToCartographic(viewer.camera.position);
      if (carto) {
        const groundElev = sampleBestElevationMeters(
          (carto.latitude * 180) / Math.PI,
          (carto.longitude * 180) / Math.PI
        );
        camHeight = Math.max(0, carto.height - groundElev);
      }
    }

    const closeHiriseT = getCloseHiriseMatchProgress(camHeight);
    const under400Km = camHeight < COLOR_SUBSTITUTION_MAX_ALTITUDE_METERS;
    const isNaturalColor = colorMode === 'natural-enhanced';
    const hasDataOverlay =
      overlays.temperature.visible ||
      overlays.radiation.visible ||
      overlays.elevation.visible ||
      overlays.water.visible;
    const isOpticalOrCtxBase = baseImagery === 'viking-natural' || baseImagery === 'ctx-grayscale';

    const layers: Array<{ layer: CesiumImageryLayer | null; targetAlpha: number; split: number }> = [];

    if (opticalLayer) {
      const showViking =
        baseImagery === 'viking-natural' ||
        baseImagery === 'ctx-grayscale' ||
        overlays.radiation.visible;
      if (baseImagery === 'viking-natural' && !overlays.radiation.visible) {
        const surfaceRedT = getSurfaceRedTintProgress(camHeight);
        applyOpticalColorForAltitude(opticalLayer, surfaceRedT, closeHiriseT, true);
      } else if (baseImagery === 'ctx-grayscale' && !overlays.radiation.visible) {
        opticalLayer.hue = 0.0;
        opticalLayer.contrast = 1.1;
        opticalLayer.brightness = 0.85;
        opticalLayer.saturation = 0.0;
        opticalLayer.gamma = 0.95;
      } else {
        opticalLayer.hue = 0.0;
        opticalLayer.contrast = 1.25;
        opticalLayer.brightness = 0.3;
        opticalLayer.saturation = 0.15;
        opticalLayer.gamma = 0.9;
      }
      layers.push({ layer: opticalLayer, targetAlpha: showViking ? 1.0 : 0.0, split: SPLIT_NONE });
    }

    if (ctxLayer) {
      applyCtxColorForAltitude(ctxLayer, camHeight, closeHiriseT);
      const useColorizedCtx =
        baseImagery === 'viking-natural' && isNaturalColor && !overlays.radiation.visible;
      const ctxOpacity = under400Km ? getCtxFadeAlpha(camHeight, closeHiriseT) : 0.0;
      layers.push({
        layer: ctxLayer,
        targetAlpha: useColorizedCtx ? ctxOpacity : 0.0,
        split: compareMode === 'ctx-grayscale' ? SPLIT_LEFT : SPLIT_NONE,
      });
    }

    if (ctxRawLayer) {
      const useRawCtx =
        (baseImagery === 'ctx-grayscale' || (baseImagery === 'viking-natural' && !isNaturalColor)) &&
        !overlays.radiation.visible;
      const rawCtxAlpha =
        compareMode === 'ctx-grayscale'
          ? 0.96
          : useRawCtx
            ? baseImagery === 'ctx-grayscale'
              ? 0.96
              : under400Km
                ? getCtxFadeAlpha(camHeight, closeHiriseT)
                : 0.0
            : 0.0;
      layers.push({
        layer: ctxRawLayer,
        targetAlpha: rawCtxAlpha,
        split: compareMode === 'ctx-grayscale' ? SPLIT_RIGHT : SPLIT_NONE,
      });
    }

    const hiriseOpacity = under400Km ? getHiriseFadeAlpha(camHeight) : 0.0;
    for (const hLayer of hiriseLayers) {
      hLayer.saturation =
        baseImagery === 'viking-natural' && isNaturalColor ? OPTICAL_COLOR_FAR.saturation : 0.0;
      layers.push({
        layer: hLayer,
        targetAlpha: isOpticalOrCtxBase && !overlays.radiation.visible ? hiriseOpacity : 0.0,
        split: SPLIT_NONE,
      });
    }

    if (redTintLayer) {
      redTintLayer.alpha = 0.0;
      redTintLayer.show = false;
      layers.push({ layer: redTintLayer, targetAlpha: 0.0, split: SPLIT_NONE });
    }

    if (reliefShadeLayer) {
      const showRelief =
        compareMode === 'mola-relief' ||
        baseImagery === 'mola-relief' ||
        overlays.elevation.visible ||
        overlays.temperature.visible ||
        overlays.water.visible;
      layers.push({
        layer: reliefShadeLayer,
        targetAlpha: showRelief ? 1.0 : 0.0,
        split: compareMode === 'mola-relief' ? SPLIT_RIGHT : SPLIT_NONE,
      });
    }

    if (temperatureLayer) {
      const activeTemp = compareMode === 'temperature' || overlays.temperature.visible;
      layers.push({
        layer: temperatureLayer,
        targetAlpha: activeTemp ? (compareMode === 'temperature' ? 0.88 : overlays.temperature.opacity) : 0.0,
        split: compareMode === 'temperature' ? SPLIT_RIGHT : SPLIT_NONE,
      });
    }

    if (radiationLayer) {
      const activeRad = compareMode === 'radiation' || overlays.radiation.visible;
      layers.push({
        layer: radiationLayer,
        targetAlpha: activeRad ? (compareMode === 'radiation' ? 0.88 : overlays.radiation.opacity) : 0.0,
        split: compareMode === 'radiation' ? SPLIT_RIGHT : SPLIT_NONE,
      });
    }

    if (elevationLayer) {
      const activeElev = compareMode === 'elevation' || overlays.elevation.visible;
      layers.push({
        layer: elevationLayer,
        targetAlpha: activeElev ? (compareMode === 'elevation' ? 0.82 : overlays.elevation.opacity) : 0.0,
        split: compareMode === 'elevation' ? SPLIT_RIGHT : SPLIT_NONE,
      });
    }

    if (waterLayer) {
      const activeWater = compareMode === 'water' || overlays.water.visible;
      layers.push({
        layer: waterLayer,
        targetAlpha: activeWater ? (compareMode === 'water' ? 0.85 : overlays.water.opacity) : 0.0,
        split: compareMode === 'water' ? SPLIT_RIGHT : SPLIT_NONE,
      });
    }

    for (const item of layers) {
      if (item.layer) {
        item.layer.splitDirection = item.split;
      }
    }

    if (layerTransitionFrameRef.current !== null) {
      window.cancelAnimationFrame(layerTransitionFrameRef.current);
    }
    const starts = layers.map(({ layer }) => layer?.alpha ?? 0);
    const hasLayerTransition = layers.some(
      ({ targetAlpha }, index) => Math.abs(targetAlpha - starts[index]) > 0.003
    );
    const cloudModeStart = cloudModeBlendRef.current;
    const cloudModeTarget =
      overlays.clouds.visible && baseImagery === 'viking-natural' && !hasDataOverlay ? 1 : 0;
    if (!hasLayerTransition && Math.abs(cloudModeTarget - cloudModeStart) <= 0.003) {
      layers.forEach(({ layer, targetAlpha }) => {
        if (!layer) return;
        layer.alpha = targetAlpha;
        layer.show = targetAlpha > 0.003;
      });
      cloudModeBlendRef.current = cloudModeTarget;
      return;
    }

    const startedAt = performance.now();
    const durationMs = 360;
    const animate = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / durationMs);
      const eased = progress * progress * (3 - 2 * progress);
      layers.forEach(({ layer, targetAlpha }, index) => {
        if (!layer) return;
        if (starts[index] <= 0.003 && targetAlpha <= 0.003) {
          layer.alpha = 0.0;
          layer.show = false;
          return;
        }
        layer.show = true;
        layer.alpha = starts[index] + (targetAlpha - starts[index]) * eased;
      });
      cloudModeBlendRef.current = cloudModeStart + (cloudModeTarget - cloudModeStart) * eased;
      if (progress < 1) {
        layerTransitionFrameRef.current = window.requestAnimationFrame(animate);
      } else {
        layers.forEach(({ layer, targetAlpha }) => {
          if (!layer) return;
          layer.alpha = targetAlpha;
          layer.show = targetAlpha > 0.003;
        });
        cloudModeBlendRef.current = cloudModeTarget;
        layerTransitionFrameRef.current = null;
      }
    };
    layerTransitionFrameRef.current = window.requestAnimationFrame(animate);

    return () => {
      if (layerTransitionFrameRef.current !== null) {
        window.cancelAnimationFrame(layerTransitionFrameRef.current);
        layerTransitionFrameRef.current = null;
      }
    };
  }, [baseImagery, colorMode, overlays, compareMode, compareSplit, mapStyle, isReady]);

  useEffect(() => {
    if (telemetryMode === 'realtime') {
      simBoostMsRef.current = 0;
    }
  }, [telemetryMode]);

  useEffect(() => {
    if (!isReady) return;
    const viewer = viewerRef.current;
    const previousLayer = temperatureLayerRef.current;
    const marsTilingScheme = marsTilingSchemeRef.current;
    if (!viewer || viewer.isDestroyed() || !previousLayer || !marsTilingScheme) return;
    if (loadedTemperatureLsRef.current === temperatureLs) return;

    const Cesium = window.Cesium;
    const provider = createMarsProceduralImageryProvider({
      Cesium,
      tilingScheme: marsTilingScheme,
      mode: 'temperature',
      solarLongitudeLs: temperatureLs,
      maximumLevel: 13,
    });
    trackImageryProviderRequestsRef.current?.(provider);
    const nextLayer = viewer.imageryLayers.addImageryProvider(provider);
    nextLayer.magnificationFilter = Cesium.TextureMagnificationFilter.LINEAR;
    nextLayer.minificationFilter = Cesium.TextureMinificationFilter.LINEAR;
    nextLayer.dayAlpha = 1.0;
    const hasDataOverlay =
      overlaysRef.current.temperature.visible ||
      overlaysRef.current.radiation.visible ||
      overlaysRef.current.elevation.visible ||
      overlaysRef.current.water.visible;
    nextLayer.nightAlpha = sunShadowEnabledRef.current && !hasDataOverlay ? 0.0 : 1.0;
    nextLayer.show =
      overlaysRef.current.temperature.visible || compareModeRef.current === 'temperature';
    nextLayer.alpha =
      compareModeRef.current === 'temperature' ? 0.88 : overlaysRef.current.temperature.opacity;
    if (compareModeRef.current === 'temperature') {
      nextLayer.splitDirection = Cesium.ImagerySplitDirection?.RIGHT ?? 1;
    }
    nextLayer.contrast = 1.12;
    nextLayer.brightness = 1;
    (viewer.imageryLayers as any).remove(previousLayer, true);
    temperatureLayerRef.current = nextLayer;
    loadedTemperatureLsRef.current = temperatureLs;
  }, [temperatureLs, isReady]);

  useEffect(() => {
    if (!isReady) return;
    const viewer = viewerRef.current;
    const marsEllipsoid = marsEllipsoidRef.current;
    const Cesium = window.Cesium;
    if (!viewer || viewer.isDestroyed() || !marsEllipsoid || !Cesium) return;

    viewer.scene.verticalExaggeration = verticalExaggeration;
    rebuildGridRef.current?.(gridEnabledRef.current, verticalExaggeration);

    for (const target of MARS_TARGETS) {
      if (target.category !== 'landmark') continue;
      const pin = pinEntitiesRef.current.get(target.id);
      if (pin) {
        const elev = sampleBestElevationMeters(target.latitude, target.longitude);
        (pin as unknown as { position: unknown }).position = Cesium.Cartesian3.fromDegrees(
          target.longitude,
          target.latitude,
          elev * verticalExaggeration + 180,
          marsEllipsoid
        );
      }
    }
  }, [verticalExaggeration, isReady]);

  // Instrument Coverage Footprints (HiRISE landing-site tiles + rover traverse polylines)
  useEffect(() => {
    if (!isReady) return;
    const viewer = viewerRef.current;
    const marsEllipsoid = marsEllipsoidRef.current;
    const Cesium = window.Cesium;
    if (!viewer || viewer.isDestroyed() || !marsEllipsoid || !Cesium) return;

    for (const e of footprintEntitiesRef.current) viewer.entities.remove(e);
    footprintEntitiesRef.current = [];
    if (!overlays.footprints) return;

    const footprintStroke = Cesium.Color.fromCssColorString('#22D3EE').withAlpha(0.88);
    const footprintFill = Cesium.Color.fromCssColorString('#06B6D4').withAlpha(0.08);
    for (const site of HIRISE_SELECTIVE_SITES) {
      const [w, s, e, n] = site.bbox;
      const ring = Cesium.Cartesian3.fromDegreesArray(
        [w, s, e, s, e, n, w, n, w, s],
        marsEllipsoid
      );
      footprintEntitiesRef.current.push(
        viewer.entities.add({
          id: `__hirise-footprint-${site.id}`,
          name: `MRO HiRISE 25 cm/px Coverage · ${site.id}`,
          polygon: {
            hierarchy: new Cesium.PolygonHierarchy(ring),
            heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
            material: footprintFill,
            outline: false,
          },
          polyline: {
            positions: ring,
            clampToGround: true,
            width: 1.75,
            material: footprintStroke,
          },
        })
      );
    }
  }, [overlays.footprints, isReady]);

  // Modeled Hypothesis Overlays (clearly tagged as interpretations, not observations)
  useEffect(() => {
    if (!isReady) return;
    const viewer = viewerRef.current;
    const marsEllipsoid = marsEllipsoidRef.current;
    const Cesium = window.Cesium;
    if (!viewer || viewer.isDestroyed() || !marsEllipsoid || !Cesium) return;

    for (const e of hypothesisEntitiesRef.current) viewer.entities.remove(e);
    hypothesisEntitiesRef.current = [];
    if (!overlays.hypotheses) return;

    for (const zone of HYPOTHESIS_ZONES) {
      const color = Cesium.Color.fromCssColorString(zone.colorHex);
      const positions = Cesium.Cartesian3.fromDegreesArray(
        zone.ringLonLat.flatMap(([lon, lat]) => [lon, lat]),
        marsEllipsoid
      );
      hypothesisEntitiesRef.current.push(
        viewer.entities.add({
          id: `__hypothesis-${zone.id}`,
          name: `${zone.name} [${zone.tag}]`,
          polyline: {
            positions,
            clampToGround: true,
            width: 2.5,
            material: new Cesium.PolylineDashMaterialProperty({
              color: color.withAlpha(0.9),
              dashLength: 16,
            }),
          },
        })
      );
    }
  }, [overlays.hypotheses, isReady]);

  // True-Scale Earth Geography Anchors (projected onto Mars's 3,396 km radius)
  useEffect(() => {
    if (!isReady) return;
    const viewer = viewerRef.current;
    const marsEllipsoid = marsEllipsoidRef.current;
    const Cesium = window.Cesium;
    if (!viewer || viewer.isDestroyed() || !marsEllipsoid || !Cesium) return;

    for (const e of scaleAnchorEntitiesRef.current) viewer.entities.remove(e);
    scaleAnchorEntitiesRef.current = [];
    if (!overlays.scaleAnchor) return;

    const anchor = SCALE_ANCHORS.find((a) => a.id === overlays.scaleAnchor);
    if (!anchor) return;

    let centerLat = 15.0;
    let centerLon = -134.0;
    const sel = MARS_TARGETS.find((t) => t.id === selectedTargetIdRef.current);
    if (sel && sel.category !== 'satellite') {
      centerLat = sel.latitude;
      centerLon = sel.longitude;
    } else {
      const canvas = viewer.scene.canvas;
      const center = new Cesium.Cartesian2(canvas.clientWidth * 0.5, canvas.clientHeight * 0.5);
      const ray = viewer.camera.getPickRay(center);
      const hit = ray
        ? viewer.scene.globe.pick(ray, viewer.scene) ?? viewer.camera.pickEllipsoid(center, marsEllipsoid)
        : viewer.camera.pickEllipsoid(center, marsEllipsoid);
      const carto = hit ? marsEllipsoid.cartesianToCartographic(hit) : undefined;
      if (carto) {
        centerLat = Cesium.Math.toDegrees(carto.latitude);
        centerLon = Cesium.Math.toDegrees(carto.longitude);
      }
    }

    const projected = projectScaleAnchorToMars(anchor, centerLat, centerLon);
    const positions = Cesium.Cartesian3.fromDegreesArray(
      projected.flatMap(([lon, lat]) => [lon, lat]),
      marsEllipsoid
    );
    const anchorColor = Cesium.Color.fromCssColorString('#F472B6');
    scaleAnchorEntitiesRef.current.push(
      viewer.entities.add({
        id: `__scale-anchor-${anchor.id}`,
        name: anchor.name,
        position: Cesium.Cartesian3.fromDegrees(
          centerLon,
          centerLat,
          sampleBestElevationMeters(centerLat, centerLon) * viewer.scene.verticalExaggeration + 1200,
          marsEllipsoid
        ),
        polygon: {
          hierarchy: new Cesium.PolygonHierarchy(positions),
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          material: anchorColor.withAlpha(0.1),
          outline: false,
        },
        polyline: {
          positions,
          clampToGround: true,
          width: 2.25,
          material: anchorColor.withAlpha(0.92),
        },
        label: {
          text: `${anchor.name} · ${anchor.spanLabel}`,
          font: '700 12px "Chakra Petch", sans-serif',
          fillColor: Cesium.Color.fromCssColorString('#FBCFE8'),
          outlineColor: Cesium.Color.fromCssColorString('#05070B'),
          outlineWidth: 3,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
      })
    );
  }, [overlays.scaleAnchor, selectedTargetId, isReady]);

  // Custom BYO GeoJSON Layer Rendering
  useEffect(() => {
    if (!isReady) return;
    const viewer = viewerRef.current;
    const marsEllipsoid = marsEllipsoidRef.current;
    const Cesium = window.Cesium;
    if (!viewer || viewer.isDestroyed() || !marsEllipsoid || !Cesium) return;

    for (const e of customGeoJsonEntitiesRef.current) viewer.entities.remove(e);
    customGeoJsonEntitiesRef.current = [];
    if (!customGeoJson) return;

    const stroke = Cesium.Color.fromCssColorString('#A78BFA');
    const fill = Cesium.Color.fromCssColorString('#8B5CF6').withAlpha(0.16);
    customGeoJson.raw.features.forEach((feat, idx) => {
      const geom = feat.geometry;
      if (!geom) return;
      const labelText =
        typeof feat.properties?.name === 'string'
          ? feat.properties.name
          : `${customGeoJson.name} #${idx + 1}`;
      if (geom.type === 'Point' && Array.isArray(geom.coordinates)) {
        const [lon, lat] = geom.coordinates as [number, number];
        const elev = sampleBestElevationMeters(lat, lon) * viewer.scene.verticalExaggeration + 220;
        customGeoJsonEntitiesRef.current.push(
          viewer.entities.add({
            id: `__byo-geojson-${idx}`,
            name: labelText,
            position: Cesium.Cartesian3.fromDegrees(lon, lat, elev, marsEllipsoid),
            point: {
              pixelSize: 9,
              color: stroke,
              outlineColor: Cesium.Color.WHITE,
              outlineWidth: 1.5,
              disableDepthTestDistance: Number.POSITIVE_INFINITY,
            },
          })
        );
      } else if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
        const coords = geom.coordinates as Array<[number, number]>;
        const positions = Cesium.Cartesian3.fromDegreesArray(
          coords.flatMap(([lon, lat]) => [lon, lat]),
          marsEllipsoid
        );
        customGeoJsonEntitiesRef.current.push(
          viewer.entities.add({
            id: `__byo-geojson-${idx}`,
            name: labelText,
            polyline: {
              positions,
              clampToGround: true,
              width: 2.5,
              material: stroke,
            },
          })
        );
      } else if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
        const outer = (geom.coordinates as Array<Array<[number, number]>>)[0];
        if (!outer || outer.length < 3) return;
        const positions = Cesium.Cartesian3.fromDegreesArray(
          outer.flatMap(([lon, lat]) => [lon, lat]),
          marsEllipsoid
        );
        customGeoJsonEntitiesRef.current.push(
          viewer.entities.add({
            id: `__byo-geojson-${idx}`,
            name: labelText,
            polygon: {
              hierarchy: new Cesium.PolygonHierarchy(positions),
              heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
              material: fill,
            },
            polyline: {
              positions,
              clampToGround: true,
              width: 2,
              material: stroke,
            },
          })
        );
      }
    });
  }, [customGeoJson, isReady]);

  useEffect(() => {
    if (!isReady) return;
    gridEnabledRef.current = gridEnabled;
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    rebuildGridRef.current?.(gridEnabled, viewer.scene.verticalExaggeration);
  }, [gridEnabled, isReady]);

  useEffect(() => {
    if (!isReady) return;
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;

    try {
      // The camera-relative DirectionalLight is installed once during Viewer setup.
      // Keep its direction stable through per-frame camera updates; do not replace it here.
      const globe = viewer.scene.globe;
      const imageryLayers = viewer.imageryLayers;
      if (!globe || !imageryLayers || typeof imageryLayers.get !== 'function') {
        throw new Error('Cesium globe or imagery layer collection is unavailable.');
      }

      const hasFullDataOverlay =
        overlays.temperature.visible ||
        overlays.radiation.visible ||
        overlays.elevation.visible ||
        overlays.water.visible;
      const effectiveShadow = sunShadowEnabled && !hasFullDataOverlay;
      globe.enableLighting = effectiveShadow;
      globe.dynamicAtmosphereLighting = effectiveShadow;
      globe.dynamicAtmosphereLightingFromSun = false;
      globe.nightFadeInDistance = 1e7;
      globe.nightFadeOutDistance = 5e7;

      // Apply the shadow toggle to every surface style; style switches must not
      // restore night-side imagery and wash out the terminator.
      for (let index = 0; index < imageryLayers.length; index += 1) {
        const layer = imageryLayers.get(index);
        if (!layer) continue;
        layer.dayAlpha = 1.0;
        layer.nightAlpha = effectiveShadow ? 0.0 : 1.0;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('[MarsGlobe] Failed to synchronize Sun lighting:', error);
      setWebglError(`Mars lighting failed to initialize: ${message}`);
    }
  }, [sunShadowEnabled, sunAzimuthDeg, baseImagery, overlays, isReady]);

  useEffect(() => {
    if (!isReady) return;
    for (const target of MARS_TARGETS) {
      if (target.category === 'satellite') continue;
      const pin = pinEntitiesRef.current.get(target.id);
      const label = pin?.label as any;
      if (label) {
        const coords = target.category === 'rover' ? getRoverCoords(target) : target;
        label.text = getTargetPinLabel(
          target,
          weatherEnabled,
          temperatureLs,
          coords.latitude,
          coords.longitude
        );
      }
    }
  }, [weatherEnabled, temperatureLs, liveRovers, isReady]);

  useEffect(() => {
    if (!measureMode && isReady) {
      clearMeasurementInternal();
    }
  }, [measureMode, isReady]);

  // Lock camera globe panning/rotating while freehand Pencil Site Analysis is active
  useEffect(() => {
    if (!isReady) return;
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;
    const controller = viewer.scene.screenSpaceCameraController;
    controller.enableRotate = !siteAnalysisMode;
    controller.enableTranslate = !siteAnalysisMode;
    if (!siteAnalysisMode && sitePolyStateRef.current.isDrawing) {
      clearSiteSelectionInternal();
    }
  }, [siteAnalysisMode, isReady]);

  // Sync temporary session pins to Cesium entities and keep labels/selection highlights fresh
  useEffect(() => {
    if (!isReady) return;
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    const createSurfacePosition = createSurfacePositionFnRef.current;
    if (!viewer || viewer.isDestroyed() || !Cesium || !createSurfacePosition) return;

    const currentIds = new Set(customPins.map((p) => p.id));
    for (const [id, entry] of customPinEntitiesRef.current.entries()) {
      if (!currentIds.has(id)) {
        viewer.entities.remove(entry.entity);
        customPinEntitiesRef.current.delete(id);
      }
    }

    const customColorHex = '#38BDF8';
    for (const pinTarget of customPins) {
      let entry = customPinEntitiesRef.current.get(pinTarget.id);
      if (!entry) {
        const horizonPos = createSurfacePosition(
          pinTarget.latitude,
          pinTarget.longitude,
          pinTarget.elevationMeters,
          180
        );
        const entity = viewer.entities.add({
          id: pinTarget.id,
          name: pinTarget.name,
          position: horizonPos,
          billboard: {
            image: createGlowPinDataUri(customColorHex, 'landmark', pinTarget.id === selectedTargetId),
            scale: pinTarget.id === selectedTargetId ? 0.62 : 0.54,
            verticalOrigin: Cesium.VerticalOrigin.CENTER,
            horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
            eyeOffset: new Cesium.Cartesian3(0.0, 0.0, -5000.0),
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
          label: {
            show: false,
            text: getTargetPinLabel(
              pinTarget,
              weatherEnabled,
              temperatureLs,
              pinTarget.latitude,
              pinTarget.longitude
            ),
            font: '600 13px "Chakra Petch", sans-serif',
            fillColor: Cesium.Color.fromCssColorString('#BAE6FD'),
            outlineColor: Cesium.Color.fromCssColorString('#05070B'),
            outlineWidth: 3,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            verticalOrigin: Cesium.VerticalOrigin.BOTTOM,
            pixelOffset: new Cesium.Cartesian2(0, -14),
            eyeOffset: new Cesium.Cartesian3(0.0, 0.0, -5000.0),
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
        });
        entry = { entity, horizonPos };
        customPinEntitiesRef.current.set(pinTarget.id, entry);
      } else {
        const isSelected = pinTarget.id === selectedTargetId;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const billboard = entry.entity.billboard as any;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const label = entry.entity.label as any;
        if (billboard) {
          billboard.image = createGlowPinDataUri(customColorHex, 'landmark', isSelected);
          billboard.scale = isSelected ? 0.62 : 0.54;
        }
        if (label) {
          label.text = getTargetPinLabel(
            pinTarget,
            weatherEnabled,
            temperatureLs,
            pinTarget.latitude,
            pinTarget.longitude
          );
        }
      }
    }
  }, [customPins, selectedTargetId, weatherEnabled, temperatureLs, isReady]);

  useEffect(() => {
    if (!isReady) return;
    for (const target of MARS_TARGETS) {
      const pin = pinEntitiesRef.current.get(target.id);
      if (pin) {
        const isSelected = target.id === selectedTargetId;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const billboard = pin.billboard as any;
        if (billboard) {
          billboard.image = createGlowPinDataUri(
            CATEGORY_COLORS[target.category],
            target.category,
            isSelected
          );
          billboard.scale = isSelected ? 0.58 : 0.5;
        }
      }
    }
  }, [selectedTargetId, isReady]);

  useEffect(() => {
    if (!isReady) return;
    const viewer = viewerRef.current;
    if (!viewer || viewer.isDestroyed()) return;

    if (selectedRegionEntityRef.current) {
      viewer.entities.remove(selectedRegionEntityRef.current);
      selectedRegionEntityRef.current = null;
    }
    selectedRegionSamplesRef.current = [];

    const target = MARS_TARGETS.find((item) => item.id === selectedTargetId);
    if (!target || target.category !== 'landmark') return;
    const areaInfo = getLocationAreaInfo(target);
    if (!areaInfo) return;

    const Cesium = window.Cesium;
    const marsEllipsoid = marsEllipsoidRef.current;
    if (!marsEllipsoid) return;
    const positions = Cesium.Cartesian3.fromDegreesArray(
      areaInfo.ringLonLat.flatMap(([lon, lat]) => [lon, lat]),
      marsEllipsoid
    );
    selectedRegionSamplesRef.current = positions;
    const regionOutlineColor = Cesium.Color.fromCssColorString('#FBBF24');
    const regionFillColor = Cesium.Color.fromCssColorString('#D97706');

    if (areaInfo.isPolarCap && areaInfo.polarCenterLatDeg !== undefined) {
      const radiusMeters = areaInfo.radiusKm * 1000;
      selectedRegionEntityRef.current = viewer.entities.add({
        id: `__mars-region-${target.id}`,
        name: `${areaInfo.name} — ${areaInfo.dimensionLabel}`,
        position: Cesium.Cartesian3.fromDegrees(0, areaInfo.polarCenterLatDeg, 0, marsEllipsoid),
        ellipse: {
          semiMajorAxis: radiusMeters,
          semiMinorAxis: radiusMeters,
          heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
          material: regionFillColor.withAlpha(0.025),
          outline: false,
        },
        polyline: {
          positions,
          clampToGround: true,
          width: 1.75,
          material: regionOutlineColor.withAlpha(0.75),
        },
      });
      return;
    }

    selectedRegionEntityRef.current = viewer.entities.add({
      id: `__mars-region-${target.id}`,
      name: `${areaInfo.name} — ${areaInfo.dimensionLabel}`,
      polygon: {
        hierarchy: new Cesium.PolygonHierarchy(positions),
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        perPositionHeight: false,
        material: regionFillColor.withAlpha(0.025),
        outline: false,
      },
      polyline: {
        positions,
        clampToGround: true,
        width: 1.75,
        material: regionOutlineColor.withAlpha(0.75),
      },
    });
  }, [selectedTargetId, isReady]);

  // Immediately toggle satellite and rover badge/orbit visibility from left-margin controls
  useEffect(() => {
    if (!isReady) return;
    for (const target of MARS_TARGETS) {
      if (target.category === 'satellite') {
        const ring = orbitRingEntitiesRef.current.get(target.id);
        const wake = orbitWakeEntitiesRef.current.get(target.id);
        if (ring) ring.show = showSatellites;
        if (wake) wake.show = showSatellites;
        if (!showSatellites) {
          const pin = pinEntitiesRef.current.get(target.id);
          const craft = spacecraftEntitiesRef.current.get(target.id);
          if (pin) pin.show = false;
          if (craft) craft.show = false;
        }
      } else if (target.category === 'rover' && !showRovers) {
        const pin = pinEntitiesRef.current.get(target.id);
        const rover = roverEntitiesRef.current.get(target.id);
        if (pin) pin.show = false;
        if (rover) rover.show = false;
      }
    }
  }, [showSatellites, showRovers, isReady]);

  return (
    <div className="relative w-full h-full bg-black">
      <div
        id="cesiumContainer"
        ref={containerRef}
        style={{
          touchAction: 'none',
          cursor:
            measureMode || routeMode || dropPinMode || siteAnalysisMode ? 'crosshair' : 'grab',
        }}
        className="w-full h-full"
        aria-label="Interactive 3D Mars Globe"
      />
      <div
        ref={labelOverlayRef}
        className="pointer-events-none absolute inset-0 z-[5] overflow-hidden select-none"
        aria-hidden="true"
      />

      {!isReady && !webglError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black z-[100]">
          <div className="relative w-full h-full max-w-full max-h-full flex items-center justify-center overflow-hidden">
            <img
              src="/assets/aistudio/image__1__b4f438d3.jpg"
              alt="Mars"
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
            <div className="relative z-10 flex flex-col items-center justify-center gap-4">
              <img
                src="/assets/aistudio/1123-Photoroom_ef752b24.png"
                alt="ILoveMars Logo"
                className="h-16 w-16 sm:h-20 sm:w-20 rounded-full object-contain drop-shadow-[0_6px_24px_rgba(0,0,0,0.85)]"
              />
              <p className="font-display text-lg sm:text-xl font-semibold tracking-wide text-white drop-shadow-sm">
                ILoveMars
              </p>
              <div className="w-12 h-12 rounded-full border-[3px] border-white/35 border-t-white animate-spin" />
            </div>
          </div>
        </div>
      )}

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/75 backdrop-blur-sm p-6 z-40">
          <div className="max-w-md rounded-2xl border border-rose-500/35 bg-[#0B0F17]/60 backdrop-blur-xl p-6 text-center shadow-[0_20px_50px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.12)]">
            <h2 className="font-display text-base font-semibold text-rose-400">
              3D Globe Unavailable
            </h2>
            <p className="mt-2 text-xs text-slate-300 leading-relaxed">{webglError}</p>
          </div>
        </div>
      )}
    </div>
  );
});
