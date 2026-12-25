import {
  BaseImageryId,
  CameraPose,
  CompareLayerMode,
  OpticalColorMode,
  ScaleAnchorId,
  VerticalExaggeration,
  WorkspaceMode,
  WorkspaceOverlays,
} from '../globe/marsLayerTypes';

export interface WorkspaceSnapshot {
  version: 1;
  mode: WorkspaceMode;
  baseImagery: BaseImageryId;
  colorMode: OpticalColorMode;
  verticalExaggeration: VerticalExaggeration;
  temperatureLs: number;
  sunAzimuthDeg: number;
  sunShadowEnabled: boolean;
  gridEnabled: boolean;
  weatherEnabled: boolean;
  showSatellites: boolean;
  showRovers: boolean;
  compareMode: CompareLayerMode;
  compareSplit: number;
  overlays: WorkspaceOverlays;
  camera?: CameraPose;
}

const VALID_MODES = new Set<WorkspaceMode>(['explore', 'study', 'gis', 'ground']);
const VALID_BASES = new Set<BaseImageryId>(['viking-natural', 'ctx-grayscale', 'mola-relief']);
const VALID_COLOR_MODES = new Set<OpticalColorMode>(['natural-enhanced', 'true-grayscale']);
const VALID_VE = new Set<VerticalExaggeration>([1, 2, 3, 5]);
const VALID_COMPARE = new Set<CompareLayerMode>([
  'none',
  'ctx-grayscale',
  'mola-relief',
  'elevation',
  'temperature',
  'radiation',
  'water',
]);
const VALID_ANCHORS = new Set<ScaleAnchorId>([
  'india',
  'maharashtra',
  'california',
  'uk',
  'grand-canyon',
  'himalaya',
]);

export function encodeWorkspaceToHash(snapshot: WorkspaceSnapshot): string {
  const params = new URLSearchParams();
  params.set('mode', snapshot.mode);
  params.set('base', snapshot.baseImagery);
  params.set('cm', snapshot.colorMode);
  params.set('ve', String(snapshot.verticalExaggeration));
  params.set('ls', String(snapshot.temperatureLs));
  params.set('az', String(Math.round(snapshot.sunAzimuthDeg)));
  params.set('sun', snapshot.sunShadowEnabled ? '1' : '0');
  if (snapshot.gridEnabled) params.set('grid', '1');
  if (snapshot.weatherEnabled) params.set('wx', '1');
  if (snapshot.showSatellites) params.set('sat', '1');
  if (snapshot.showRovers) params.set('rov', '1');
  if (snapshot.compareMode !== 'none') {
    params.set('cmp', snapshot.compareMode);
    params.set('split', snapshot.compareSplit.toFixed(2));
  }

  const activeOverlays: string[] = [];
  if (snapshot.overlays.elevation.visible) activeOverlays.push(`el:${snapshot.overlays.elevation.opacity.toFixed(2)}`);
  if (snapshot.overlays.temperature.visible) activeOverlays.push(`tp:${snapshot.overlays.temperature.opacity.toFixed(2)}`);
  if (snapshot.overlays.radiation.visible) activeOverlays.push(`rd:${snapshot.overlays.radiation.opacity.toFixed(2)}`);
  if (snapshot.overlays.water.visible) activeOverlays.push(`wt:${snapshot.overlays.water.opacity.toFixed(2)}`);
  if (!snapshot.overlays.clouds.visible) activeOverlays.push('noclouds');
  if (snapshot.overlays.footprints) activeOverlays.push('fp');
  if (snapshot.overlays.hypotheses) activeOverlays.push('hyp');
  if (activeOverlays.length > 0) params.set('ov', activeOverlays.join(','));
  if (snapshot.overlays.scaleAnchor) params.set('anc', snapshot.overlays.scaleAnchor);

  if (snapshot.camera) {
    params.set('lat', snapshot.camera.latDeg.toFixed(4));
    params.set('lon', snapshot.camera.lonDeg.toFixed(4));
    params.set('alt', String(Math.round(snapshot.camera.altMeters)));
    params.set('hdg', String(Math.round(snapshot.camera.headingDeg)));
    params.set('tilt', String(Math.round(snapshot.camera.tiltDeg)));
  }

  return `#${params.toString()}`;
}

export function decodeWorkspaceFromHash(hashString: string): Partial<WorkspaceSnapshot> | null {
  if (!hashString || hashString.length < 2) return null;
  const raw = hashString.startsWith('#') ? hashString.slice(1) : hashString;
  const params = new URLSearchParams(raw);
  if (Array.from(params.keys()).length === 0) return null;

  const out: Partial<WorkspaceSnapshot> = {};

  const mode = params.get('mode') as WorkspaceMode | null;
  if (mode && VALID_MODES.has(mode)) out.mode = mode;

  const base = params.get('base') as BaseImageryId | null;
  if (base && VALID_BASES.has(base)) out.baseImagery = base;

  const cm = params.get('cm') as OpticalColorMode | null;
  if (cm && VALID_COLOR_MODES.has(cm)) out.colorMode = cm;

  const ve = Number(params.get('ve')) as VerticalExaggeration;
  if (VALID_VE.has(ve)) out.verticalExaggeration = ve;

  const ls = Number(params.get('ls'));
  if (Number.isFinite(ls) && ls >= 0 && ls <= 330) out.temperatureLs = Math.round(ls / 30) * 30;

  const az = Number(params.get('az'));
  if (Number.isFinite(az)) out.sunAzimuthDeg = ((az % 360) + 360) % 360;

  if (params.has('sun')) out.sunShadowEnabled = params.get('sun') !== '0';
  if (params.has('grid')) out.gridEnabled = params.get('grid') === '1';
  if (params.has('wx')) out.weatherEnabled = params.get('wx') === '1';
  if (params.has('sat')) out.showSatellites = params.get('sat') === '1';
  if (params.has('rov')) out.showRovers = params.get('rov') === '1';

  const cmp = params.get('cmp') as CompareLayerMode | null;
  if (cmp && VALID_COMPARE.has(cmp)) out.compareMode = cmp;
  const split = Number(params.get('split'));
  if (Number.isFinite(split)) out.compareSplit = Math.max(0.1, Math.min(0.9, split));

  const ovRaw = params.get('ov');
  const anc = params.get('anc') as ScaleAnchorId | null;
  if (ovRaw !== null || anc) {
    const tokens = ovRaw ? ovRaw.split(',') : [];
    const findOpacity = (prefix: string, def: number) => {
      const hit = tokens.find((t) => t.startsWith(`${prefix}:`));
      if (!hit) return def;
      const n = Number(hit.slice(prefix.length + 1));
      return Number.isFinite(n) ? Math.max(0.1, Math.min(1, n)) : def;
    };
    out.overlays = {
      elevation: {
        visible: tokens.some((t) => t.startsWith('el:')),
        opacity: findOpacity('el', 0.72),
      },
      temperature: {
        visible: tokens.some((t) => t.startsWith('tp:')),
        opacity: findOpacity('tp', 0.85),
      },
      radiation: {
        visible: tokens.some((t) => t.startsWith('rd:')),
        opacity: findOpacity('rd', 0.85),
      },
      water: {
        visible: tokens.some((t) => t.startsWith('wt:')),
        opacity: findOpacity('wt', 0.78),
      },
      clouds: {
        visible: !tokens.includes('noclouds'),
        opacity: 1.0,
      },
      footprints: tokens.includes('fp'),
      hypotheses: tokens.includes('hyp'),
      scaleAnchor: anc && VALID_ANCHORS.has(anc) ? anc : null,
    };
  }

  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));
  const alt = Number(params.get('alt'));
  if (Number.isFinite(lat) && Number.isFinite(lon) && Number.isFinite(alt)) {
    const hdg = Number(params.get('hdg'));
    const tilt = Number(params.get('tilt'));
    out.camera = {
      latDeg: Math.max(-89, Math.min(89, lat)),
      lonDeg: ((((lon + 180) % 360) + 360) % 360) - 180,
      altMeters: Math.max(1000, Math.min(23_000_000, alt)),
      headingDeg: Number.isFinite(hdg) ? ((hdg % 360) + 360) % 360 : 0,
      tiltDeg: Number.isFinite(tilt) ? Math.max(0, Math.min(80, tilt)) : 0,
    };
  }

  return out;
}
