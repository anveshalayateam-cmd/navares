import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  CATEGORY_COLORS,
  MARS_CONSTANTS,
  MARS_TARGETS,
  MarsTarget,
} from '../data/marsData';
import { getLocationAreaInfo } from '../data/marsFeatureOutlines';
import {
  computeSatelliteCartesian,
  createGlowPinDataUri,
  sampleSatelliteOrbitArc,
} from '../utils/marsMath';
import {
  computeSurfaceRadiationDoseFromElev,
  doseToBlackGreenRgb,
  elevationToGrayscaleRgb,
  formatMarsSurfaceTempC,
  getMarsSurfaceTempC,
  sampleTesTemperatureFast,
  tempToRainbowRgb,
} from '../utils/marsOverlayMaps';
import {
  computeOptimalSurvivalRoute,
  marsGeodesicKm,
  wrapLongitudeDeg,
} from '../utils/marsPathfinder';
import {
  SitePolygonVertex,
  computePolygonMetricsKm,
  unwrapPolygonRing,
} from '../utils/marsWaterModel';
import { loadMolaMegdrRaster, sampleElevationAt } from '../utils/molaMegdr';
import type { MapStyleMode } from './MapStyleBar';
import type { LiveSatellitePosition, MarsGlobeHandle, MarsGlobeProps } from './MarsGlobe';

const R_MARS = MARS_CONSTANTS.EQUATORIAL_RADIUS; // 3_396_190 m
const MIN_ALT_M = 10;
const MAX_ALT_M = 23_000_000;
const DEFAULT_ALT_M = 20_000_000;
const DEFAULT_LAT_DEG = 12;
const DEFAULT_LON_DEG = 65;
const FOV_RAD = (54 * Math.PI) / 180;
const TAN_HALF_FOV = Math.tan(FOV_RAD * 0.5);
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const DEFAULT_HAZE_INTENSITY = 0.5;
const SURFACE_SECONDARY_PIN_MAX_DIST_METERS = 4_800_000;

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

const TEX_W = 2048;
const TEX_H = 1024;
const DATA_TEX_W = 1024;
const DATA_TEX_H = 512;

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface CameraFrame {
  camPos: Vec3;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function latLonToUnit(latDeg: number, lonDeg: number): Vec3 {
  const lat = latDeg * DEG_TO_RAD;
  const lon = lonDeg * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  return {
    x: cosLat * Math.cos(lon),
    y: cosLat * Math.sin(lon),
    z: Math.sin(lat),
  };
}

function normalizeVec(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function crossVec(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dotVec(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function buildCameraFrame(
  centerLatDeg: number,
  centerLonDeg: number,
  headingRad: number,
  altitudeMeters: number
): CameraFrame {
  const forward = latLonToUnit(centerLatDeg, centerLonDeg);
  const worldNorth: Vec3 = { x: 0, y: 0, z: 1 };
  let east = crossVec(worldNorth, forward);
  if (Math.hypot(east.x, east.y, east.z) < 1e-6) {
    east = { x: 0, y: 1, z: 0 };
  } else {
    east = normalizeVec(east);
  }
  const north = normalizeVec(crossVec(forward, east));

  const cosH = Math.cos(headingRad);
  const sinH = Math.sin(headingRad);
  const right: Vec3 = {
    x: east.x * cosH - north.x * sinH,
    y: east.y * cosH - north.y * sinH,
    z: east.z * cosH - north.z * sinH,
  };
  const up: Vec3 = {
    x: north.x * cosH + east.x * sinH,
    y: north.y * cosH + east.y * sinH,
    z: north.z * cosH + east.z * sinH,
  };

  const radiusPlusAlt = R_MARS + altitudeMeters;
  return {
    camPos: {
      x: forward.x * radiusPlusAlt,
      y: forward.y * radiusPlusAlt,
      z: forward.z * radiusPlusAlt,
    },
    right,
    up,
    forward,
  };
}

function rayIntersectMars(
  frame: CameraFrame,
  altitudeMeters: number,
  px: number,
  py: number,
  width: number,
  height: number
): { latDeg: number; lonDeg: number; unit: Vec3 } | null {
  const focalPx = (height * 0.5) / TAN_HALF_FOV;
  const rx = px - width * 0.5;
  const ry = height * 0.5 - py;
  const rayDir = normalizeVec({
    x: frame.right.x * rx + frame.up.x * ry - frame.forward.x * focalPx,
    y: frame.right.y * rx + frame.up.y * ry - frame.forward.y * focalPx,
    z: frame.right.z * rx + frame.up.z * ry - frame.forward.z * focalPx,
  });

  const b = dotVec(frame.camPos, rayDir);
  const c = altitudeMeters * (2 * R_MARS + altitudeMeters);
  const disc = b * b - c;
  if (disc < 0) return null;

  const t = -b - Math.sqrt(disc);
  if (t <= 0) return null;

  const hit: Vec3 = {
    x: frame.camPos.x + rayDir.x * t,
    y: frame.camPos.y + rayDir.y * t,
    z: frame.camPos.z + rayDir.z * t,
  };
  const unit = normalizeVec(hit);
  const latDeg = Math.asin(clamp(unit.z, -1, 1)) * RAD_TO_DEG;
  const lonDeg = Math.atan2(unit.y, unit.x) * RAD_TO_DEG;
  return { latDeg, lonDeg, unit };
}

function projectPointToScreen(
  point: Vec3,
  frame: CameraFrame,
  width: number,
  height: number
): { x: number; y: number; visible: boolean; camDepth: number } {
  const rel: Vec3 = {
    x: point.x - frame.camPos.x,
    y: point.y - frame.camPos.y,
    z: point.z - frame.camPos.z,
  };
  const camX = dotVec(rel, frame.right);
  const camY = dotVec(rel, frame.up);
  const camZ = -dotVec(rel, frame.forward);
  if (camZ <= 10) {
    return { x: 0, y: 0, visible: false, camDepth: camZ };
  }

  const ptR = Math.hypot(point.x, point.y, point.z);
  const camR = Math.hypot(frame.camPos.x, frame.camPos.y, frame.camPos.z);
  const cosAngle = clamp(dotVec(point, frame.camPos) / Math.max(1, ptR * camR), -1, 1);
  const maxCosHorizon =
    ((R_MARS * 0.996) / Math.max(R_MARS, camR)) *
      ((R_MARS * 0.996) / Math.max(R_MARS, ptR)) -
    Math.sqrt(
      Math.max(0, 1 - Math.pow((R_MARS * 0.996) / Math.max(R_MARS, camR), 2)) *
        Math.max(0, 1 - Math.pow((R_MARS * 0.996) / Math.max(R_MARS, ptR), 2))
    );

  const focalPx = (height * 0.5) / TAN_HALF_FOV;
  const x = width * 0.5 + (camX / camZ) * focalPx;
  const y = height * 0.5 - (camY / camZ) * focalPx;
  return {
    x,
    y,
    visible:
      cosAngle >= maxCosHorizon &&
      x >= -48 &&
      x <= width + 48 &&
      y >= -48 &&
      y <= height + 48,
    camDepth: camZ,
  };
}

function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453123;
  return n - Math.floor(n);
}

function fbmMars(lonDeg: number, latDeg: number): number {
  const x = (lonDeg + 180) * 0.045;
  const y = (latDeg + 90) * 0.045;
  const a = Math.sin(x * 1.1 + Math.cos(y * 1.3)) * 0.5 + 0.5;
  const b = Math.cos(x * 2.7 - y * 2.1 + 1.4) * 0.5 + 0.5;
  const c = Math.sin(x * 5.9 + y * 6.3 + 2.2) * 0.5 + 0.5;
  return a * 0.5 + b * 0.32 + c * 0.18;
}

function buildProceduralOpticalPixel(lonDeg: number, latDeg: number): [number, number, number] {
  const elev = sampleElevationAt(lonDeg, latDeg);
  const eRight = sampleElevationAt(lonDeg + 0.35, latDeg);
  const eUp = sampleElevationAt(lonDeg, Math.min(89.9, latDeg + 0.35));
  const shade = clamp(1.0 + ((elev - eRight) * 0.00028 + (eUp - elev) * 0.00022), 0.58, 1.38);

  const capLat =
    latDeg >= 0
      ? 79.5 + Math.sin(lonDeg * 0.09) * 2.5
      : -78.5 + Math.cos(lonDeg * 0.11) * 2.5;
  if (Math.abs(latDeg) > Math.abs(capLat)) {
    const ice = smoothstep(Math.abs(capLat), Math.abs(capLat) + 3.5, Math.abs(latDeg));
    const dust = fbmMars(lonDeg, latDeg) * 0.14;
    const baseR = lerp(186, 232 - dust * 35, ice) * shade;
    const baseG = lerp(128, 224 - dust * 32, ice) * shade;
    const baseB = lerp(96, 214 - dust * 28, ice) * shade;
    return [clampByte(baseR), clampByte(baseG), clampByte(baseB)];
  }

  const syrtis = Math.exp(
    -(Math.pow((lonDeg - 67) / 19, 2) + Math.pow((latDeg - 9) / 16, 2))
  );
  const acidalia = Math.exp(
    -(Math.pow((lonDeg + 28) / 28, 2) + Math.pow((latDeg - 44) / 18, 2))
  );
  const southernDark =
    smoothstep(-5, -45, latDeg) *
    Math.exp(-Math.pow((((lonDeg - 10 + 360) % 360) - 180) / 130, 2)) *
    0.55;
  const basaltMask = clamp(syrtis * 0.9 + acidalia * 0.72 + southernDark * 0.65, 0, 1);

  const noise = fbmMars(lonDeg, latDeg);
  const elevNorm = clamp((elev + 6500) / 18000, 0, 1);

  const r = (lerp(196, 118, basaltMask) + (noise - 0.5) * 34 + elevNorm * 22) * shade;
  const g = (lerp(122, 82, basaltMask) + (noise - 0.5) * 24 + elevNorm * 16) * shade;
  const b = (lerp(82, 62, basaltMask) + (noise - 0.5) * 16 + elevNorm * 10) * shade;

  return [clampByte(r), clampByte(g), clampByte(b)];
}

export const MarsFallbackGlobe = forwardRef<MarsGlobeHandle, MarsGlobeProps>(
  function MarsFallbackGlobe(
    {
      selectedTargetId,
      mapStyle,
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
    },
    ref
  ) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);

    const opticalTexRef = useRef<Uint8ClampedArray | null>(null);
    const hasVikingImageryRef = useRef<boolean>(false);
    const tempTexRef = useRef<Uint8ClampedArray | null>(null);
    const radTexRef = useRef<Uint8ClampedArray | null>(null);
    const elevTexRef = useRef<Uint8ClampedArray | null>(null);
    const loadedTempLsRef = useRef<number>(NaN);
    const [molaLoaded, setMolaLoaded] = useState(false);

    const cameraRef = useRef({
      latDeg: DEFAULT_LAT_DEG,
      lonDeg: DEFAULT_LON_DEG,
      headingRad: 0,
      altitudeMeters: DEFAULT_ALT_M,
      velLat: 0,
      velLon: 0,
    });
    const zoomDirRef = useRef<-1 | 0 | 1>(0);
    const animRef = useRef<{
      startLat: number;
      startLon: number;
      startAlt: number;
      startHeading: number;
      targetLat: number;
      targetLon: number;
      targetAlt: number;
      targetHeading: number;
      startTime: number;
      durationMs: number;
    } | null>(null);

    const measurePointsRef = useRef<Array<{ latDeg: number; lonDeg: number; elevMeters: number }>>([]);
    const routeStartRef = useRef<{ latDeg: number; lonDeg: number; elevMeters: number } | null>(null);
    const routeResultRef = useRef<ReturnType<typeof computeOptimalSurvivalRoute> | null>(null);
    const siteDrawRef = useRef<{ isDrawing: boolean; vertices: SitePolygonVertex[] }>({
      isDrawing: false,
      vertices: [],
    });

    const propsRef = useRef({
      selectedTargetId,
      mapStyle,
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
    });
    propsRef.current = {
      selectedTargetId,
      mapStyle,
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
    };

    const callbacksRef = useRef({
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
    });
    callbacksRef.current = {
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
    };

    const simBoostMsRef = useRef(0);
    const pinIconCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
    const starsRef = useRef<Array<{ x: number; y: number; r: number; a: number }>>([]);
    const projectedHitsRef = useRef<Array<{ target: MarsTarget; x: number; y: number }>>([]);

    const flyTo = (targetLat: number, targetLon: number, targetAlt: number, targetHeading = 0) => {
      const cam = cameraRef.current;
      cam.velLat = 0;
      cam.velLon = 0;
      animRef.current = {
        startLat: cam.latDeg,
        startLon: cam.lonDeg,
        startAlt: cam.altitudeMeters,
        startHeading: cam.headingRad,
        targetLat: clamp(targetLat, -89.5, 89.5),
        targetLon: wrapLongitudeDeg(targetLon),
        targetAlt: clamp(targetAlt, MIN_ALT_M, MAX_ALT_M),
        targetHeading,
        startTime: performance.now(),
        durationMs: 900,
      };
    };

    useImperativeHandle(ref, () => ({
      zoomToLocation: (lat, lon, alt = 650_000) => flyTo(lat, lon, alt),
      zoomToTarget: (target) => {
        const alt =
          target.category === 'satellite'
            ? 2_200_000
            : target.category === 'rover'
              ? 42_000
              : 1_200_000;
        const roverFix = target.category === 'rover' ? propsRef.current.liveRovers[target.id] : undefined;
        flyTo(roverFix?.latitude ?? target.latitude, roverFix?.longitude ?? target.longitude, alt);
      },
      startZoomIn: () => {
        animRef.current = null;
        zoomDirRef.current = 1;
      },
      startZoomOut: () => {
        animRef.current = null;
        zoomDirRef.current = -1;
      },
      stopZoom: () => {
        zoomDirRef.current = 0;
      },
      wheelZoom: (deltaY: number) => {
        animRef.current = null;
        const factor = Math.exp(clamp(deltaY, -240, 240) * 0.0022);
        cameraRef.current.altitudeMeters = clamp(
          cameraRef.current.altitudeMeters * factor,
          MIN_ALT_M,
          MAX_ALT_M
        );
      },
      toggle3DView: () => {
        const cam = cameraRef.current;
        const targetAlt = cam.altitudeMeters > 1_200_000 ? 60_000 : DEFAULT_ALT_M;
        flyTo(cam.latDeg, cam.lonDeg, targetAlt, cam.headingRad);
      },
      setCameraTilt: () => {
        // Software globe keeps nadir lock
      },
      setCameraHeading: (headingDeg: number) => {
        cameraRef.current.headingRad = headingDeg * DEG_TO_RAD;
      },
      resetNorth: () => {
        const cam = cameraRef.current;
        flyTo(cam.latDeg, cam.lonDeg, cam.altitudeMeters, 0);
      },
      resetGlobe: () => {
        flyTo(DEFAULT_LAT_DEG, DEFAULT_LON_DEG, DEFAULT_ALT_M, 0);
      },
      clearMeasurement: () => {
        measurePointsRef.current = [];
        callbacksRef.current.onMeasureHasPointAChange(false);
        callbacksRef.current.onMeasureLivePreviewChange(null);
        callbacksRef.current.onMeasureResultChange(null);
      },
      clearSurvivalRoute: () => {
        routeStartRef.current = null;
        routeResultRef.current = null;
        callbacksRef.current.onRouteStartChange(null);
        callbacksRef.current.onRouteResultChange(null);
      },
      clearSiteSelection: () => {
        siteDrawRef.current = { isDrawing: false, vertices: [] };
        callbacksRef.current.onSiteDrawingChange(false);
        callbacksRef.current.onSiteDrawLivePreviewChange(null);
      },
    }));

    useEffect(() => {
      if (!measureMode) {
        measurePointsRef.current = [];
        callbacksRef.current.onMeasureHasPointAChange(false);
        callbacksRef.current.onMeasureLivePreviewChange(null);
        callbacksRef.current.onMeasureResultChange(null);
      }
    }, [measureMode]);

    useEffect(() => {
      if (!siteAnalysisMode && siteDrawRef.current.isDrawing) {
        siteDrawRef.current = { isDrawing: false, vertices: [] };
        callbacksRef.current.onSiteDrawingChange(false);
        callbacksRef.current.onSiteDrawLivePreviewChange(null);
      }
    }, [siteAnalysisMode]);

    useEffect(() => {
      let cancelled = false;

      if (starsRef.current.length === 0) {
        const stars: Array<{ x: number; y: number; r: number; a: number }> = [];
        for (let i = 0; i < 360; i += 1) {
          stars.push({
            x: hash2d(i, 1.3),
            y: hash2d(i, 4.7),
            r: hash2d(i, 9.1) > 0.9 ? 1.05 : 0.55,
            a: 0.18 + hash2d(i, 15.2) * 0.55,
          });
        }
        starsRef.current = stars;
      }

      const buildDataTextures = () => {
        const rad = new Uint8ClampedArray(DATA_TEX_W * DATA_TEX_H * 4);
        const elevArr = new Uint8ClampedArray(DATA_TEX_W * DATA_TEX_H * 4);

        if (!hasVikingImageryRef.current) {
          const optical = new Uint8ClampedArray(TEX_W * TEX_H * 4);
          for (let y = 0; y < TEX_H; y += 2) {
            const latDeg = 90 - ((y + 0.5) / TEX_H) * 180;
            for (let x = 0; x < TEX_W; x += 2) {
              const lonDeg = -180 + ((x + 0.5) / TEX_W) * 360;
              const [or, og, ob] = buildProceduralOpticalPixel(lonDeg, latDeg);
              for (let dy = 0; dy < 2; dy += 1) {
                for (let dx = 0; dx < 2; dx += 1) {
                  const idx = ((y + dy) * TEX_W + (x + dx)) * 4;
                  optical[idx] = or;
                  optical[idx + 1] = og;
                  optical[idx + 2] = ob;
                  optical[idx + 3] = 255;
                }
              }
            }
          }
          opticalTexRef.current = optical;
        }

        for (let y = 0; y < DATA_TEX_H; y += 1) {
          const latDeg = 90 - ((y + 0.5) / DATA_TEX_H) * 180;
          for (let x = 0; x < DATA_TEX_W; x += 1) {
            const lonDeg = -180 + ((x + 0.5) / DATA_TEX_W) * 360;
            const idx = (y * DATA_TEX_W + x) * 4;

            const elev = sampleElevationAt(lonDeg, latDeg);
            const dose = computeSurfaceRadiationDoseFromElev(elev);
            const [rr, rg, rb] = doseToBlackGreenRgb(dose);
            rad[idx] = rr;
            rad[idx + 1] = rg;
            rad[idx + 2] = rb;
            rad[idx + 3] = 255;

            const [er, eg, eb] = elevationToGrayscaleRgb(elev);
            elevArr[idx] = er;
            elevArr[idx + 1] = eg;
            elevArr[idx + 2] = eb;
            elevArr[idx + 3] = 255;
          }
        }

        radTexRef.current = rad;
        elevTexRef.current = elevArr;
      };

      const loadVikingTiles = (zoom: 1 | 2) => {
        const cols = zoom === 1 ? 4 : 8;
        const rows = zoom === 1 ? 2 : 4;
        const dstTileW = TEX_W / cols;
        const dstTileH = TEX_H / rows;
        const tileCanvas = document.createElement('canvas');
        tileCanvas.width = dstTileW;
        tileCanvas.height = dstTileH;
        const tCtx = tileCanvas.getContext('2d');
        if (!tCtx) return;

        let loadedForLevel = 0;
        for (let row = 0; row < rows; row += 1) {
          for (let col = 0; col < cols; col += 1) {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              if (cancelled || !opticalTexRef.current) return;
              tCtx.clearRect(0, 0, dstTileW, dstTileH);
              tCtx.drawImage(img, 0, 0, dstTileW, dstTileH);
              try {
                const data = tCtx.getImageData(0, 0, dstTileW, dstTileH).data;
                const target = opticalTexRef.current;
                const baseX = col * dstTileW;
                const baseY = row * dstTileH;
                for (let ty = 0; ty < dstTileH; ty += 1) {
                  const outY = baseY + ty;
                  for (let tx = 0; tx < dstTileW; tx += 1) {
                    const outX = baseX + tx;
                    const srcIdx = (ty * dstTileW + tx) * 4;
                    const dstIdx = (outY * TEX_W + outX) * 4;
                    target[dstIdx] = data[srcIdx];
                    target[dstIdx + 1] = data[srcIdx + 1];
                    target[dstIdx + 2] = data[srcIdx + 2];
                    target[dstIdx + 3] = 255;
                  }
                }
                loadedForLevel += 1;
                if (zoom === 2 || loadedForLevel >= cols * rows) {
                  hasVikingImageryRef.current = true;
                }
              } catch {
                // Ignore tainted canvas if CORS fails
              }
            };
            img.src = `https://trek.nasa.gov/tiles/Mars/EQ/Mars_Viking_MDIM21_ClrMosaic_global_232m/1.0.0/default/default028mm/${zoom}/${row}/${col}.jpg`;
          }
        }
      };

      buildDataTextures();
      loadVikingTiles(1);
      loadVikingTiles(2);
      onGlobeReady?.(true);

      loadMolaMegdrRaster()
        .then(() => {
          if (cancelled) return;
          buildDataTextures();
          loadedTempLsRef.current = NaN;
          setMolaLoaded(true);
        })
        .catch(() => {
          // Keep procedural fallback if MOLA binary fails
        });

      return () => {
        cancelled = true;
      };
    }, [onGlobeReady]);

    useEffect(() => {
      if (loadedTempLsRef.current === temperatureLs && tempTexRef.current) return;
      const temp = new Uint8ClampedArray(DATA_TEX_W * DATA_TEX_H * 4);
      for (let y = 0; y < DATA_TEX_H; y += 1) {
        const latDeg = 90 - ((y + 0.5) / DATA_TEX_H) * 180;
        for (let x = 0; x < DATA_TEX_W; x += 1) {
          const lonDeg = -180 + ((x + 0.5) / DATA_TEX_W) * 360;
          const elev = sampleElevationAt(lonDeg, latDeg);
          const tempC = sampleTesTemperatureFast(latDeg, lonDeg, temperatureLs);
          const [er, eg, eb] = elevationToGrayscaleRgb(elev);
          const [tr, tg, tb] =
            tempC === null ? [er, eg, eb] : tempToRainbowRgb(tempC);
          const idx = (y * DATA_TEX_W + x) * 4;
          temp[idx] = tempC === null ? er : Math.round(tr * 0.82 + er * 0.18);
          temp[idx + 1] = tempC === null ? eg : Math.round(tg * 0.82 + eg * 0.18);
          temp[idx + 2] = tempC === null ? eb : Math.round(tb * 0.82 + eb * 0.18);
          temp[idx + 3] = 255;
        }
      }
      tempTexRef.current = temp;
      loadedTempLsRef.current = temperatureLs;
    }, [temperatureLs, molaLoaded]);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const bufferCanvas = document.createElement('canvas');
      const bufferCtx = bufferCanvas.getContext('2d');
      if (!bufferCtx) return;

      let bufferImgData: ImageData | null = null;
      let dragging = false;
      let dragMoved = false;
      let lastPointerX = 0;
      let lastPointerY = 0;
      let pointerDownX = 0;
      let pointerDownY = 0;
      let activePointerId: number | null = null;
      let lastTelemetryPush = 0;
      let lastSatPush = 0;
      let lastFrameNow = performance.now();
      let hoverLatLon: { latDeg: number; lonDeg: number; x: number; y: number } | null = null;

      const resizeCanvas = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
        const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
      };
      resizeCanvas();

      const getPinIcon = (colorHex: string, category: MarsTarget['category'], selected: boolean) => {
        const key = `${colorHex}-${category}-${selected ? '1' : '0'}`;
        const existing = pinIconCacheRef.current.get(key);
        if (existing) return existing;
        const img = new Image();
        img.src = createGlowPinDataUri(colorHex, category, selected);
        pinIconCacheRef.current.set(key, img);
        return img;
      };

      const pickCanvasLatLon = (clientX: number, clientY: number) => {
        const rect = canvas.getBoundingClientRect();
        const px = clientX - rect.left;
        const py = clientY - rect.top;
        const cam = cameraRef.current;
        const frame = buildCameraFrame(cam.latDeg, cam.lonDeg, cam.headingRad, cam.altitudeMeters);
        const hit = rayIntersectMars(frame, cam.altitudeMeters, px, py, rect.width, rect.height);
        return hit ? { ...hit, px, py } : null;
      };

      const onPointerDown = (e: PointerEvent) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        animRef.current = null;
        activePointerId = e.pointerId;
        canvas.setPointerCapture?.(e.pointerId);
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;
        pointerDownX = e.clientX;
        pointerDownY = e.clientY;
        dragMoved = false;

        if (propsRef.current.siteAnalysisMode) {
          const hit = pickCanvasLatLon(e.clientX, e.clientY);
          if (hit) {
            siteDrawRef.current = {
              isDrawing: true,
              vertices: [{ latDeg: hit.latDeg, lonDeg: hit.lonDeg }],
            };
            callbacksRef.current.onSiteDrawingChange(true);
            callbacksRef.current.onSiteDrawLivePreviewChange({
              pointCount: 1,
              perimeterKm: 0,
              areaKm2: 0,
            });
          }
          return;
        }

        dragging = true;
      };

      const onPointerMove = (e: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        const hit = pickCanvasLatLon(e.clientX, e.clientY);
        if (hit) {
          hoverLatLon = { latDeg: hit.latDeg, lonDeg: hit.lonDeg, x: hit.px, y: hit.py };
          const elev = sampleElevationAt(hit.lonDeg, hit.latDeg);
          callbacksRef.current.onCursorTelemetryChange({
            latDeg: hit.latDeg,
            lonDeg: hit.lonDeg,
            elevationMeters: elev,
          });
          if (propsRef.current.measureMode && measurePointsRef.current.length === 1) {
            const pA = measurePointsRef.current[0];
            const distM = marsGeodesicKm(pA.latDeg, pA.lonDeg, hit.latDeg, hit.lonDeg) * 1000;
            callbacksRef.current.onMeasureLivePreviewChange({
              distanceMeters: distM,
              x: hit.px,
              y: hit.py,
            });
          }
        } else {
          hoverLatLon = null;
          callbacksRef.current.onCursorTelemetryChange(null);
          callbacksRef.current.onMeasureLivePreviewChange(null);
        }

        if (propsRef.current.siteAnalysisMode && siteDrawRef.current.isDrawing && hit) {
          const verts = siteDrawRef.current.vertices;
          const prev = verts[verts.length - 1];
          if (!prev || marsGeodesicKm(prev.latDeg, prev.lonDeg, hit.latDeg, hit.lonDeg) > 1.5) {
            verts.push({ latDeg: hit.latDeg, lonDeg: hit.lonDeg });
            const metrics = verts.length >= 3 ? computePolygonMetricsKm(verts) : null;
            callbacksRef.current.onSiteDrawLivePreviewChange({
              pointCount: verts.length,
              perimeterKm: metrics?.perimeterKm ?? 0,
              areaKm2: metrics?.areaKm2 ?? 0,
            });
          }
          return;
        }

        if (!dragging || activePointerId !== e.pointerId) return;
        const dx = e.clientX - lastPointerX;
        const dy = e.clientY - lastPointerY;
        lastPointerX = e.clientX;
        lastPointerY = e.clientY;

        if (Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY) > 4) {
          dragMoved = true;
        }

        const cam = cameraRef.current;
        const angularPerPx =
          (2 * TAN_HALF_FOV * Math.min(cam.altitudeMeters, R_MARS * 1.4)) /
          (R_MARS * Math.max(200, rect.height));
        const degScale = Math.max(0.0005, angularPerPx * RAD_TO_DEG * 1.15);
        const cosH = Math.cos(cam.headingRad);
        const sinH = Math.sin(cam.headingRad);
        const rotatedDx = dx * cosH + dy * sinH;
        const rotatedDy = dy * cosH - dx * sinH;

        const cosLat = Math.max(0.2, Math.cos(cam.latDeg * DEG_TO_RAD));
        const dLon = (-rotatedDx * degScale) / cosLat;
        const dLat = rotatedDy * degScale;

        cam.lonDeg = wrapLongitudeDeg(cam.lonDeg + dLon);
        cam.latDeg = clamp(cam.latDeg + dLat, -89.2, 89.2);
        cam.velLon = dLon * 0.45;
        cam.velLat = dLat * 0.45;
      };

      const onPointerUp = (e: PointerEvent) => {
        if (propsRef.current.siteAnalysisMode && siteDrawRef.current.isDrawing) {
          const verts = [...siteDrawRef.current.vertices];
          siteDrawRef.current.isDrawing = false;
          callbacksRef.current.onSiteDrawingChange(false);
          callbacksRef.current.onSiteDrawLivePreviewChange(null);
          if (verts.length >= 3) {
            callbacksRef.current.onSitePolygonComplete(verts);
          } else {
            siteDrawRef.current.vertices = [];
          }
          activePointerId = null;
          return;
        }

        if (activePointerId === e.pointerId) {
          dragging = false;
          activePointerId = null;
          canvas.releasePointerCapture?.(e.pointerId);
        }

        if (dragMoved) return;

        const rect = canvas.getBoundingClientRect();
        const px = e.clientX - rect.left;
        const py = e.clientY - rect.top;

        if (!propsRef.current.measureMode && !propsRef.current.routeMode && !propsRef.current.dropPinMode) {
          let bestHit: MarsTarget | null = null;
          let bestDist = 20;
          for (const item of projectedHitsRef.current) {
            const d = Math.hypot(item.x - px, item.y - py);
            if (d < bestDist) {
              bestDist = d;
              bestHit = item.target;
            }
          }
          if (bestHit) {
            callbacksRef.current.onSelectTarget(bestHit);
            return;
          }
        }

        const hit = pickCanvasLatLon(e.clientX, e.clientY);
        if (!hit) {
          if (!propsRef.current.measureMode && !propsRef.current.routeMode && !propsRef.current.dropPinMode) {
            callbacksRef.current.onSelectTarget(null);
          }
          return;
        }

        const elev = sampleElevationAt(hit.lonDeg, hit.latDeg);
        if (propsRef.current.dropPinMode) {
          callbacksRef.current.onDropPinPoint({
            latDeg: hit.latDeg,
            lonDeg: hit.lonDeg,
            elevMeters: elev,
          });
          return;
        }

        if (propsRef.current.measureMode) {
          const pts = measurePointsRef.current;
          if (pts.length === 0 || pts.length >= 2) {
            measurePointsRef.current = [{ latDeg: hit.latDeg, lonDeg: hit.lonDeg, elevMeters: elev }];
            callbacksRef.current.onMeasureHasPointAChange(true);
            callbacksRef.current.onMeasureResultChange(null);
          } else {
            const pointA = pts[0];
            const pointB = { latDeg: hit.latDeg, lonDeg: hit.lonDeg, elevMeters: elev };
            measurePointsRef.current = [pointA, pointB];
            const distM = marsGeodesicKm(pointA.latDeg, pointA.lonDeg, pointB.latDeg, pointB.lonDeg) * 1000;
            callbacksRef.current.onMeasureLivePreviewChange(null);
            callbacksRef.current.onMeasureResultChange({
              pointA,
              pointB,
              surfaceDistanceMeters: distM,
              elevationDeltaMeters: pointB.elevMeters - pointA.elevMeters,
            });
          }
          return;
        }

        if (propsRef.current.routeMode) {
          if (!routeStartRef.current || routeResultRef.current) {
            const start = { latDeg: hit.latDeg, lonDeg: hit.lonDeg, elevMeters: elev };
            routeStartRef.current = start;
            routeResultRef.current = null;
            callbacksRef.current.onRouteStartChange(start);
            callbacksRef.current.onRouteResultChange(null);
          } else {
            const result = computeOptimalSurvivalRoute(
              routeStartRef.current,
              { latDeg: hit.latDeg, lonDeg: hit.lonDeg, elevMeters: elev },
              propsRef.current.temperatureLs
            );
            routeResultRef.current = result;
            callbacksRef.current.onRouteResultChange(result);
          }
          return;
        }

        callbacksRef.current.onSelectTarget(null);
      };

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        animRef.current = null;
        const factor = Math.exp(clamp(e.deltaY, -240, 240) * 0.0022);
        cameraRef.current.altitudeMeters = clamp(
          cameraRef.current.altitudeMeters * factor,
          MIN_ALT_M,
          MAX_ALT_M
        );
      };

      const onPointerLeave = () => {
        hoverLatLon = null;
        callbacksRef.current.onCursorTelemetryChange(null);
        callbacksRef.current.onMeasureLivePreviewChange(null);
      };

      window.addEventListener('resize', resizeCanvas);
      canvas.addEventListener('pointerdown', onPointerDown);
      canvas.addEventListener('pointermove', onPointerMove);
      canvas.addEventListener('pointerup', onPointerUp);
      canvas.addEventListener('pointercancel', onPointerUp);
      canvas.addEventListener('pointerleave', onPointerLeave);
      canvas.addEventListener('wheel', onWheel, { passive: false });

      let rafId = 0;

      const renderFrame = (now: number) => {
        const dtSec = Math.min(0.05, Math.max(0.001, (now - lastFrameNow) / 1000));
        lastFrameNow = now;
        resizeCanvas();

        const cam = cameraRef.current;
        if (propsRef.current.telemetryMode === 'simulation100x') {
          simBoostMsRef.current += dtSec * 99 * 1000;
        } else {
          simBoostMsRef.current = 0;
        }

        if (animRef.current) {
          const anim = animRef.current;
          const t = clamp((now - anim.startTime) / anim.durationMs, 0, 1);
          const eased = 1 - Math.pow(1 - t, 3);
          const dLon = ((anim.targetLon - anim.startLon + 540) % 360) - 180;
          cam.latDeg = lerp(anim.startLat, anim.targetLat, eased);
          cam.lonDeg = wrapLongitudeDeg(anim.startLon + dLon * eased);
          cam.altitudeMeters = Math.exp(
            lerp(Math.log(anim.startAlt), Math.log(anim.targetAlt), eased)
          );
          cam.headingRad = lerp(anim.startHeading, anim.targetHeading, eased);
          if (t >= 1) animRef.current = null;
        } else {
          if (zoomDirRef.current !== 0) {
            const zoomFactor = Math.exp(-zoomDirRef.current * dtSec * 1.45);
            cam.altitudeMeters = clamp(cam.altitudeMeters * zoomFactor, MIN_ALT_M, MAX_ALT_M);
          }
          if (!dragging && (Math.abs(cam.velLat) > 1e-4 || Math.abs(cam.velLon) > 1e-4)) {
            cam.latDeg = clamp(cam.latDeg + cam.velLat, -89.2, 89.2);
            cam.lonDeg = wrapLongitudeDeg(cam.lonDeg + cam.velLon);
            cam.velLat *= 0.91;
            cam.velLon *= 0.91;
          }
        }

        const cssW = canvas.clientWidth || 1;
        const cssH = canvas.clientHeight || 1;
        const dpr = canvas.width / cssW;
        const isInteracting = dragging || animRef.current !== null || zoomDirRef.current !== 0;

        const maxBufDim = isInteracting
          ? Math.min(720, Math.max(480, Math.round(Math.max(cssW, cssH) * 0.72)))
          : Math.min(1120, Math.max(720, Math.round(Math.max(cssW, cssH) * Math.min(dpr, 1.25))));
        const aspect = cssW / cssH;
        const bufW = aspect >= 1 ? maxBufDim : Math.max(240, Math.round(maxBufDim * aspect));
        const bufH = aspect >= 1 ? Math.max(240, Math.round(maxBufDim / aspect)) : maxBufDim;
        if (bufferCanvas.width !== bufW || bufferCanvas.height !== bufH || !bufferImgData) {
          bufferCanvas.width = bufW;
          bufferCanvas.height = bufH;
          bufferImgData = bufferCtx.createImageData(bufW, bufH);
        }

        const pixels = bufferImgData.data;
        pixels.fill(0);
        const {
          mapStyle: curStyle,
          sunShadowEnabled: curShadow,
          gridEnabled: curGrid,
          weatherEnabled: curWeather,
          showSatellites: curShowSats,
          showRovers: curShowRovers,
          selectedTargetId: curSelectedId,
          customPins: curCustomPins,
          liveRovers: curLiveRovers,
          liveOrbiterElements: curLiveOrbiters,
        } = propsRef.current;

        const isOptical = curStyle === 'optical';
        const tex = isOptical
          ? opticalTexRef.current
          : curStyle === 'temperature'
            ? tempTexRef.current ?? opticalTexRef.current
            : curStyle === 'radiation'
              ? radTexRef.current ?? opticalTexRef.current
              : elevTexRef.current ?? opticalTexRef.current;
        const texW = isOptical ? TEX_W : DATA_TEX_W;
        const texH = isOptical ? TEX_H : DATA_TEX_H;

        const frame = buildCameraFrame(cam.latDeg, cam.lonDeg, cam.headingRad, cam.altitudeMeters);
        const sunDir = normalizeVec({
          x: frame.forward.x * 0.623 - frame.right.x * 0.66 - frame.up.x * 0.42,
          y: frame.forward.y * 0.623 - frame.right.y * 0.66 - frame.up.y * 0.42,
          z: frame.forward.z * 0.623 - frame.right.z * 0.66 - frame.up.z * 0.42,
        });
        const focalPx = (bufH * 0.5) / TAN_HALF_FOV;
        const cTerm = cam.altitudeMeters * (2 * R_MARS + cam.altitudeMeters);
        const camDist = R_MARS + cam.altitudeMeters;
        const sinHorizon = clamp(R_MARS / camDist, 0, 1);
        const tanHorizon = sinHorizon / Math.max(1e-4, Math.sqrt(Math.max(1e-6, 1 - sinHorizon * sinHorizon)));
        const radiusPxApprox =
          cam.altitudeMeters > R_MARS * 0.18 ? tanHorizon * focalPx * 1.14 + 14 : Math.max(bufW, bufH);
        const minPx = Math.max(0, Math.floor(bufW * 0.5 - radiusPxApprox));
        const maxPx = Math.min(bufW - 1, Math.ceil(bufW * 0.5 + radiusPxApprox));
        const minPy = Math.max(0, Math.floor(bufH * 0.5 - radiusPxApprox));
        const maxPy = Math.min(bufH - 1, Math.ceil(bufH * 0.5 + radiusPxApprox));

        const showShadow = curShadow && isOptical;
        const closeDetailAmt = smoothstep(500_000, 18_000, cam.altitudeMeters);
        const hazeStrength = DEFAULT_HAZE_INTENSITY;
        const aaDiscThreshold = Math.max(1e6, 2 * R_MARS * (camDist / focalPx) * 1.65);

        for (let py = minPy; py <= maxPy; py += 1) {
          const ry = bufH * 0.5 - (py + 0.5);
          for (let px = minPx; px <= maxPx; px += 1) {
            const rx = px + 0.5 - bufW * 0.5;
            const outIdx = (py * bufW + px) * 4;

            const rdx = frame.right.x * rx + frame.up.x * ry - frame.forward.x * focalPx;
            const rdy = frame.right.y * rx + frame.up.y * ry - frame.forward.y * focalPx;
            const rdz = frame.right.z * rx + frame.up.z * ry - frame.forward.z * focalPx;
            const invLen = 1 / Math.hypot(rdx, rdy, rdz);
            const dx = rdx * invLen;
            const dy = rdy * invLen;
            const dz = rdz * invLen;

            const bTerm = frame.camPos.x * dx + frame.camPos.y * dy + frame.camPos.z * dz;
            const disc = bTerm * bTerm - cTerm;

            if (disc < 0) {
              if (isOptical) {
                const cosCenter = -(dx * frame.forward.x + dy * frame.forward.y + dz * frame.forward.z);
                const sinAngle = Math.sqrt(Math.max(0, 1 - cosCenter * cosCenter));
                const limbDist = Math.max(0, sinAngle - sinHorizon);
                const halo = Math.exp(-limbDist * (cam.altitudeMeters > 2_000_000 ? 190 : 48)) * 0.34;
                if (halo > 0.004) {
                  const rimDay = showShadow
                    ? 0.25 + 0.75 * smoothstep(-0.4, 0.3, dx * sunDir.x + dy * sunDir.y + dz * sunDir.z)
                    : 1.0;
                  const a = clampByte(halo * rimDay * 255);
                  pixels[outIdx] = 212;
                  pixels[outIdx + 1] = 218;
                  pixels[outIdx + 2] = 230;
                  pixels[outIdx + 3] = a;
                }
              }
              continue;
            }

            const t = -bTerm - Math.sqrt(disc);
            const hx = frame.camPos.x + dx * t;
            const hy = frame.camPos.y + dy * t;
            const hz = frame.camPos.z + dz * t;
            const invR = 1 / Math.hypot(hx, hy, hz);
            const nx = hx * invR;
            const ny = hy * invR;
            const nz = hz * invR;

            let r = 180;
            let g = 105;
            let b = 72;

            if (tex) {
              const u = (Math.atan2(ny, nx) * RAD_TO_DEG + 180) / 360;
              const v = (90 - Math.asin(clamp(nz, -1, 1)) * RAD_TO_DEG) / 180;
              const fx = clamp(u * texW - 0.5, 0, texW - 1.001);
              const fy = clamp(v * texH - 0.5, 0, texH - 1.001);
              const x0 = fx | 0;
              const y0 = fy | 0;
              const x1 = (x0 + 1) % texW;
              const y1 = Math.min(texH - 1, y0 + 1);
              const tx = fx - x0;
              const ty = fy - y0;

              const i00 = (y0 * texW + x0) * 4;
              const i10 = (y0 * texW + x1) * 4;
              const i01 = (y1 * texW + x0) * 4;
              const i11 = (y1 * texW + x1) * 4;

              const w00 = (1 - tx) * (1 - ty);
              const w10 = tx * (1 - ty);
              const w01 = (1 - tx) * ty;
              const w11 = tx * ty;

              r = tex[i00] * w00 + tex[i10] * w10 + tex[i01] * w01 + tex[i11] * w11;
              g = tex[i00 + 1] * w00 + tex[i10 + 1] * w10 + tex[i01 + 1] * w01 + tex[i11 + 1] * w11;
              b = tex[i00 + 2] * w00 + tex[i10 + 2] * w10 + tex[i01 + 2] * w01 + tex[i11 + 2] * w11;
            }

            if (closeDetailAmt > 0.01) {
              const grain =
                Math.sin(nx * 2400 + ny * 1900) * Math.cos(nz * 2200 - nx * 1600) * 12 * closeDetailAmt;
              r += grain;
              g += grain * 0.85;
              b += grain * 0.7;
            }

            const ndotv = clamp(-(nx * dx + ny * dy + nz * dz), 0, 1);
            if (isOptical) {
              const limbHaze = Math.pow(1 - ndotv, 2.5) * (0.24 + hazeStrength * 0.34);
              r = lerp(r, 214, limbHaze);
              g = lerp(g, 212, limbHaze);
              b = lerp(b, 218, limbHaze);
            }

            if (showShadow) {
              const ndotl = nx * sunDir.x + ny * sunDir.y + nz * sunDir.z;
              const light = smoothstep(-0.14, 0.34, ndotl);
              const shade = 0.02 + 0.98 * light;
              r *= shade;
              g *= shade;
              b *= shade;
            }

            const edgeAlpha = clamp(Math.sqrt(disc) / Math.sqrt(aaDiscThreshold), 0, 1);
            pixels[outIdx] = clampByte(r);
            pixels[outIdx + 1] = clampByte(g);
            pixels[outIdx + 2] = clampByte(b);
            pixels[outIdx + 3] = clampByte(edgeAlpha * 255);
          }
        }

        bufferCtx.putImageData(bufferImgData, 0, 0);

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, cssW, cssH);

        for (const s of starsRef.current) {
          ctx.fillStyle = `rgba(226, 232, 240, ${s.a.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(s.x * cssW, s.y * cssH, s.r, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bufferCanvas, 0, 0, cssW, cssH);

        if (curGrid) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.lineWidth = 1;
          for (let lat = -75; lat <= 75; lat += 15) {
            ctx.beginPath();
            let started = false;
            for (let lon = -180; lon <= 180; lon += 6) {
              const u = latLonToUnit(lat, lon);
              const p = projectPointToScreen(
                { x: u.x * R_MARS, y: u.y * R_MARS, z: u.z * R_MARS },
                frame,
                cssW,
                cssH
              );
              if (p.visible) {
                if (!started) {
                  ctx.moveTo(p.x, p.y);
                  started = true;
                } else {
                  ctx.lineTo(p.x, p.y);
                }
              } else {
                started = false;
              }
            }
            ctx.stroke();
          }
          for (let lon = -180; lon < 180; lon += 15) {
            ctx.beginPath();
            let started = false;
            for (let lat = -88; lat <= 88; lat += 6) {
              const u = latLonToUnit(lat, lon);
              const p = projectPointToScreen(
                { x: u.x * R_MARS, y: u.y * R_MARS, z: u.z * R_MARS },
                frame,
                cssW,
                cssH
              );
              if (p.visible) {
                if (!started) {
                  ctx.moveTo(p.x, p.y);
                  started = true;
                } else {
                  ctx.lineTo(p.x, p.y);
                }
              } else {
                started = false;
              }
            }
            ctx.stroke();
          }
        }

        const selTarget = MARS_TARGETS.find((t) => t.id === curSelectedId);
        if (selTarget?.category === 'landmark') {
          const areaInfo = getLocationAreaInfo(selTarget);
          if (areaInfo) {
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
            ctx.fillStyle = 'rgba(217, 119, 6, 0.08)';
            ctx.lineWidth = 1.75;
            ctx.beginPath();
            let started = false;
            for (const [lon, lat] of areaInfo.ringLonLat) {
              const u = latLonToUnit(lat, lon);
              const p = projectPointToScreen(
                { x: u.x * R_MARS, y: u.y * R_MARS, z: u.z * R_MARS },
                frame,
                cssW,
                cssH
              );
              if (p.visible) {
                if (!started) {
                  ctx.moveTo(p.x, p.y);
                  started = true;
                } else {
                  ctx.lineTo(p.x, p.y);
                }
              }
            }
            if (started) {
              ctx.closePath();
              ctx.fill();
              ctx.stroke();
            }
          }
        }

        if (measurePointsRef.current.length >= 1) {
          const pts = [...measurePointsRef.current];
          if (pts.length === 1 && hoverLatLon) {
            pts.push({
              latDeg: hoverLatLon.latDeg,
              lonDeg: hoverLatLon.lonDeg,
              elevMeters: 0,
            });
          }
          if (pts.length === 2) {
            ctx.strokeStyle = '#38BDF8';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            let started = false;
            for (let i = 0; i <= 24; i += 1) {
              const t = i / 24;
              const lat = lerp(pts[0].latDeg, pts[1].latDeg, t);
              const lon = lerp(pts[0].lonDeg, pts[1].lonDeg, t);
              const u = latLonToUnit(lat, lon);
              const p = projectPointToScreen(
                { x: u.x * R_MARS, y: u.y * R_MARS, z: u.z * R_MARS },
                frame,
                cssW,
                cssH
              );
              if (p.visible) {
                if (!started) {
                  ctx.moveTo(p.x, p.y);
                  started = true;
                } else {
                  ctx.lineTo(p.x, p.y);
                }
              }
            }
            ctx.stroke();
          }
        }

        if (routeResultRef.current?.waypoints?.length) {
          ctx.strokeStyle = '#34D399';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          let started = false;
          for (const wp of routeResultRef.current.waypoints) {
            const u = latLonToUnit(wp.latDeg, wp.lonDeg);
            const p = projectPointToScreen(
              { x: u.x * R_MARS, y: u.y * R_MARS, z: u.z * R_MARS },
              frame,
              cssW,
              cssH
            );
            if (p.visible) {
              if (!started) {
                ctx.moveTo(p.x, p.y);
                started = true;
              } else {
                ctx.lineTo(p.x, p.y);
              }
            }
          }
          ctx.stroke();
        }

        if (siteDrawRef.current.vertices.length >= 2) {
          const ring = unwrapPolygonRing(siteDrawRef.current.vertices);
          ctx.strokeStyle = '#22D3EE';
          ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          let started = false;
          for (const v of ring) {
            const u = latLonToUnit(v.latDeg, v.lonDeg);
            const p = projectPointToScreen(
              { x: u.x * R_MARS, y: u.y * R_MARS, z: u.z * R_MARS },
              frame,
              cssW,
              cssH
            );
            if (p.visible) {
              if (!started) {
                ctx.moveTo(p.x, p.y);
                started = true;
              } else {
                ctx.lineTo(p.x, p.y);
              }
            }
          }
          if (started) {
            if (!siteDrawRef.current.isDrawing) {
              ctx.closePath();
              ctx.fill();
            }
            ctx.stroke();
          }
        }

        const effectiveMs = Date.now() + simBoostMsRef.current;
        const satUpdates: Record<string, LiveSatellitePosition> = {};
        const nextHits: Array<{ target: MarsTarget; x: number; y: number }> = [];

        if (curShowSats) {
          for (const target of MARS_TARGETS) {
            if (target.category !== 'satellite' || !target.orbit) continue;
            const liveElem = curLiveOrbiters[target.id];
            const arcPts = sampleSatelliteOrbitArc(target, effectiveMs, 360, 72, false, liveElem);
            ctx.strokeStyle =
              target.id === curSelectedId
                ? 'rgba(56, 189, 248, 0.85)'
                : 'rgba(148, 163, 184, 0.35)';
            ctx.lineWidth = target.id === curSelectedId ? 1.8 : 1;
            ctx.beginPath();
            let started = false;
            for (const pt of arcPts) {
              const p = projectPointToScreen(pt, frame, cssW, cssH);
              if (p.visible) {
                if (!started) {
                  ctx.moveTo(p.x, p.y);
                  started = true;
                } else {
                  ctx.lineTo(p.x, p.y);
                }
              } else {
                started = false;
              }
            }
            ctx.stroke();
          }
        }

        interface LabelCandidate {
          target: MarsTarget;
          x: number;
          y: number;
          labelText: string;
          isPrimary: boolean;
          priority: number;
          distMeters: number;
        }
        const labelCandidates: LabelCandidate[] = [];

        const allTargets = [...MARS_TARGETS, ...curCustomPins];
        for (const target of allTargets) {
          if (target.category === 'satellite' && !curShowSats) continue;
          if (target.category === 'rover' && !curShowRovers) continue;

          let pt: Vec3;
          let latDeg = target.latitude;
          let lonDeg = target.longitude;

          if (target.category === 'satellite' && target.orbit) {
            const liveElem = curLiveOrbiters[target.id];
            const satPos = computeSatelliteCartesian(target, effectiveMs, liveElem);
            pt = { x: satPos.x, y: satPos.y, z: satPos.z };
            latDeg = satPos.latDeg;
            lonDeg = satPos.lonDeg;
            satUpdates[target.id] = {
              latDeg: satPos.latDeg,
              lonDeg: satPos.lonDeg,
              altKm: satPos.altKm,
              velocityKmS: satPos.velocityKmS,
              source: liveElem?.source ?? 'utc-keplerian',
            };
          } else {
            if (target.category === 'rover') {
              const fix = curLiveRovers[target.id];
              if (fix) {
                latDeg = fix.latitude;
                lonDeg = fix.longitude;
              }
            }
            const u = latLonToUnit(latDeg, lonDeg);
            pt = { x: u.x * R_MARS, y: u.y * R_MARS, z: u.z * R_MARS };
          }

          const distMeters = Math.hypot(
            pt.x - frame.camPos.x,
            pt.y - frame.camPos.y,
            pt.z - frame.camPos.z
          );
          const isSelected = target.id === curSelectedId;
          const isPrimary =
            target.category === 'landmark'
              ? PRIMARY_GLOBAL_LANDMARK_IDS.has(target.id)
              : target.category === 'rover'
                ? true
                : true;
          if (
            target.category === 'landmark' &&
            !target.isCustomPin &&
            !isSelected &&
            !isPrimary &&
            distMeters > SURFACE_SECONDARY_PIN_MAX_DIST_METERS
          ) {
            continue;
          }

          const screen = projectPointToScreen(pt, frame, cssW, cssH);
          if (!screen.visible) continue;

          const colorHex = target.isCustomPin
            ? '#38BDF8'
            : CATEGORY_COLORS[target.category];
          const icon = getPinIcon(colorHex, target.category, isSelected);
          const iconSize = isSelected ? 17 : 13;
          if (icon.complete && icon.naturalWidth > 0) {
            ctx.drawImage(icon, screen.x - iconSize / 2, screen.y - iconSize / 2, iconSize, iconSize);
          } else {
            ctx.fillStyle = colorHex;
            ctx.beginPath();
            ctx.arc(screen.x, screen.y, isSelected ? 4.5 : 3.2, 0, Math.PI * 2);
            ctx.fill();
          }

          let labelText = target.shortName || target.name;
          if (curWeather && target.category !== 'satellite') {
            const tC = getMarsSurfaceTempC(latDeg, lonDeg, propsRef.current.temperatureLs);
            labelText = `${labelText} • ${formatMarsSurfaceTempC(tC)}`;
          }
          const priority = isSelected
            ? 1000
            : target.category === 'rover'
              ? 700
              : target.category === 'landmark'
                ? isPrimary
                  ? 600
                  : 200
                : 500;
          labelCandidates.push({
            target,
            x: screen.x,
            y: screen.y,
            labelText,
            isPrimary,
            priority,
            distMeters,
          });
          nextHits.push({ target, x: screen.x, y: screen.y });
        }

        labelCandidates.sort((a, b) => b.priority - a.priority || a.distMeters - b.distMeters);
        const placedBoxes: Array<{ left: number; right: number; top: number; bottom: number }> = [];
        const padX = 8;
        const padY = 6;

        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        for (const cand of labelCandidates) {
          const isSelected = cand.target.id === curSelectedId;
          ctx.font = cand.isPrimary
            ? '700 13px "Chakra Petch", sans-serif'
            : '600 11px "Chakra Petch", sans-serif';
          const textW = ctx.measureText(cand.labelText).width;
          const textH = cand.isPrimary ? 15 : 13;
          const anchorX = cand.x;
          const anchorY = cand.y - 9;
          const left = anchorX - textW * 0.5;
          const right = anchorX + textW * 0.5;
          const top = anchorY - textH;
          const bottom = anchorY;

          let overlaps = false;
          for (const box of placedBoxes) {
            if (
              left - padX < box.right &&
              right + padX > box.left &&
              top - padY < box.bottom &&
              bottom + padY > box.top
            ) {
              overlaps = true;
              break;
            }
          }
          if (overlaps) continue;

          placedBoxes.push({ left, right, top, bottom });
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(5, 7, 11, 0.94)';
          ctx.strokeText(cand.labelText, anchorX, anchorY);
          ctx.fillStyle = cand.target.isCustomPin
            ? '#BAE6FD'
            : isSelected
              ? '#FFFFFF'
              : '#F8FAFC';
          ctx.fillText(cand.labelText, anchorX, anchorY);
        }

        projectedHitsRef.current = nextHits;

        ctx.restore();

        if (now - lastTelemetryPush > 100) {
          lastTelemetryPush = now;
          const metersPerPixel =
            (2 * Math.max(1, cam.altitudeMeters) * TAN_HALF_FOV) / Math.max(1, cssH);
          callbacksRef.current.onCameraTelemetryChange({
            altitudeAboveEllipsoidMeters: cam.altitudeMeters,
            metersPerPixel,
            tiltDeg: 0,
          });
          callbacksRef.current.onHeadingChange(cam.headingRad);
        }

        if (curShowSats && now - lastSatPush > 250) {
          lastSatPush = now;
          callbacksRef.current.onLiveSatellitesUpdate(satUpdates);
        }

        rafId = requestAnimationFrame(renderFrame);
      };

      rafId = requestAnimationFrame(renderFrame);

      return () => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resizeCanvas);
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('pointermove', onPointerMove);
        canvas.removeEventListener('pointerup', onPointerUp);
        canvas.removeEventListener('pointercancel', onPointerUp);
        canvas.removeEventListener('pointerleave', onPointerLeave);
        canvas.removeEventListener('wheel', onWheel);
        callbacksRef.current.onCameraTelemetryChange(null);
      };
    }, []);

    return (
      <div className="relative w-full h-full bg-black">
        <canvas
          ref={canvasRef}
          style={{
            touchAction: 'none',
            cursor:
              measureMode || routeMode || dropPinMode || siteAnalysisMode ? 'crosshair' : 'grab',
          }}
          className="w-full h-full block"
          aria-label="Interactive 3D Mars Globe"
        />
      </div>
    );
  }
);
