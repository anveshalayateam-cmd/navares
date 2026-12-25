export type WorkspaceMode = 'explore' | 'study' | 'gis' | 'ground';

export type BaseImageryId = 'viking-natural' | 'ctx-grayscale' | 'mola-relief';

export type OpticalColorMode = 'natural-enhanced' | 'true-grayscale';

export type VerticalExaggeration = 1 | 2 | 3 | 5;

export type CompareLayerMode =
  | 'none'
  | 'ctx-grayscale'
  | 'mola-relief'
  | 'elevation'
  | 'temperature'
  | 'radiation'
  | 'water';

export type ScaleAnchorId =
  | 'india'
  | 'maharashtra'
  | 'california'
  | 'uk'
  | 'grand-canyon'
  | 'himalaya';

export interface OverlayLayerConfig {
  visible: boolean;
  opacity: number;
}

export interface WorkspaceOverlays {
  elevation: OverlayLayerConfig;
  temperature: OverlayLayerConfig;
  radiation: OverlayLayerConfig;
  water: OverlayLayerConfig;
  clouds: OverlayLayerConfig;
  footprints: boolean;
  hypotheses: boolean;
  scaleAnchor: ScaleAnchorId | null;
}

export interface CameraPose {
  latDeg: number;
  lonDeg: number;
  altMeters: number;
  headingDeg: number;
  tiltDeg: number;
}

export interface MarsGeoJsonGeometry {
  type: 'Point' | 'LineString' | 'Polygon' | 'MultiPolygon';
  coordinates: unknown;
}

export interface MarsGeoJsonFeature {
  type: 'Feature';
  properties?: Record<string, unknown> | null;
  geometry: MarsGeoJsonGeometry;
}

export interface MarsGeoJsonCollection {
  type: 'FeatureCollection';
  features: MarsGeoJsonFeature[];
}

export interface CustomGeoJsonOverlay {
  id: string;
  name: string;
  featureCount: number;
  raw: MarsGeoJsonCollection;
}

export const DEFAULT_OVERLAYS: WorkspaceOverlays = {
  elevation: { visible: false, opacity: 0.72 },
  temperature: { visible: false, opacity: 0.85 },
  radiation: { visible: false, opacity: 0.85 },
  water: { visible: false, opacity: 0.78 },
  clouds: { visible: true, opacity: 1.0 },
  footprints: false,
  hypotheses: false,
  scaleAnchor: null,
};

export interface LayerProvenanceBadge {
  label: string;
  tone: 'observed' | 'enhanced' | 'model' | 'synthetic';
  detail: string;
}

export function getActiveProvenanceBadges(
  baseImagery: BaseImageryId,
  colorMode: OpticalColorMode,
  overlays: WorkspaceOverlays,
  verticalExaggeration: VerticalExaggeration
): LayerProvenanceBadge[] {
  const badges: LayerProvenanceBadge[] = [];

  if (baseImagery === 'viking-natural') {
    if (colorMode === 'natural-enhanced') {
      badges.push({
        label: 'APPROX. NATURAL COLOR + COLORIZED CTX/HiRISE',
        tone: 'enhanced',
        detail:
          '232 m Viking MDIM 2.1 global color; close-range 5 m CTX & 0.25 m HiRISE grayscale mosaics are dynamically Viking-colorized.',
      });
    } else {
      badges.push({
        label: 'VIKING COLOR + UNMODIFIED GRAYSCALE CTX/HiRISE',
        tone: 'observed',
        detail:
          'Below 400 km, MRO CTX (~5 m/px) and HiRISE (~0.25 m/px) render in unmodified monochrome radiometry without color synthesis.',
      });
    }
  } else if (baseImagery === 'ctx-grayscale') {
    badges.push({
      label: 'GRAYSCALE MRO CTX + HiRISE',
      tone: 'observed',
      detail: 'Direct monochrome orbital imagery (Caltech Murray Lab CTX1 + Mars Trek HiRISE).',
    });
  } else {
    badges.push({
      label: 'MOLA + HRSC SHADED RELIEF',
      tone: 'observed',
      detail: 'NASA Mars Trek 200 m/px MOLA/HRSC hillshade relief.',
    });
  }

  if (overlays.clouds.visible && baseImagery === 'viking-natural') {
    badges.push({
      label: 'SYNTHETIC CLOUDS',
      tone: 'synthetic',
      detail: 'Limb aerosol/cloud veil is procedurally generated, not live meteorology.',
    });
  }

  if (overlays.radiation.visible) {
    badges.push({
      label: 'RADIATION MODEL',
      tone: 'model',
      detail: '1D MOLA atmospheric column shielding curve calibrated to Curiosity MSL RAD.',
    });
  }

  if (overlays.temperature.visible) {
    badges.push({
      label: 'MGS TES RETRIEVALS',
      tone: 'observed',
      detail: 'Binned daytime TES retrievals with multi-season fill where sparse.',
    });
  }

  if (overlays.water.visible) {
    badges.push({
      label: 'ODYSSEY GRS/NS HYDRATION',
      tone: 'observed',
      detail: '2001 Mars Odyssey GRS H2O (5°×5°) + Neutron Spectrometer WEH.',
    });
  }

  if (overlays.hypotheses) {
    badges.push({
      label: 'HYPOTHESIS OVERLAY',
      tone: 'model',
      detail: 'Paleo-shoreline & basin contours represent scientific hypotheses, not observations.',
    });
  }

  if (verticalExaggeration !== 1) {
    badges.push({
      label: `VE ${verticalExaggeration}× (MEASUREMENTS 1× TRUE)`,
      tone: 'enhanced',
      detail: `3D terrain height is visually scaled ${verticalExaggeration}×; telemetry, profiles, and distances use true 1× datum.`,
    });
  }

  return badges;
}
