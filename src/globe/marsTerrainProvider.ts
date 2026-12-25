import {
  MDEM_NATIVE_MAX_LEVEL,
  fetchMdemTileWithBorders,
  prefetchMdemBaseTiles,
  sampleCachedMdemElevationMeters,
  sampleStitchedMdemUv,
} from '../utils/marsMdemTerrain';
import { sampleElevationAt } from '../utils/molaMegdr';

const MOLA_TILE_SIZE = 65;
const MOLA_MAX_LEVEL = 12;
const MOLA_SKIRT_HEIGHT_METERS = 900;
const MDEM_FETCH_TIMEOUT_MS = 2600;

export interface ElevationProfileSample {
  distanceMeters: number;
  elevationMeters: number;
  latDeg: number;
  lonDeg: number;
  source: 'MDEM200M' | 'MOLA';
}

/**
 * Samples the highest-resolution cached elevation at (latDeg, lonDeg),
 * preferring NASA/USGS MDEM200M (200 m/px) when cached and falling back
 * smoothly to the bundled 16-bit MOLA MEGDR raster.
 */
export function sampleBestElevationMeters(latDeg: number, lonDeg: number): number {
  const mdem = sampleCachedMdemElevationMeters(latDeg, lonDeg);
  if (mdem !== null && Number.isFinite(mdem)) {
    return mdem;
  }
  return sampleElevationAt(lonDeg, latDeg);
}

/**
 * Computes a great-circle elevation cross-section between A and B using true 1x
 * unexaggerated planetary elevation values.
 */
export function sampleElevationProfile(
  latADeg: number,
  lonADeg: number,
  latBDeg: number,
  lonBDeg: number,
  totalDistanceMeters: number,
  samples = 48
): ElevationProfileSample[] {
  const count = Math.max(2, samples);
  const toRad = Math.PI / 180;
  const toDeg = 180 / Math.PI;

  const phi1 = latADeg * toRad;
  const lam1 = lonADeg * toRad;
  const phi2 = latBDeg * toRad;
  const lam2 = lonBDeg * toRad;

  const p1x = Math.cos(phi1) * Math.cos(lam1);
  const p1y = Math.cos(phi1) * Math.sin(lam1);
  const p1z = Math.sin(phi1);

  const p2x = Math.cos(phi2) * Math.cos(lam2);
  const p2y = Math.cos(phi2) * Math.sin(lam2);
  const p2z = Math.sin(phi2);

  const dot = Math.max(-1, Math.min(1, p1x * p2x + p1y * p2y + p1z * p2z));
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);

  const out: ElevationProfileSample[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    let x: number;
    let y: number;
    let z: number;
    if (sinOmega < 1e-6) {
      x = p1x + (p2x - p1x) * t;
      y = p1y + (p2y - p1y) * t;
      z = p1z + (p2z - p1z) * t;
      const len = Math.hypot(x, y, z) || 1;
      x /= len;
      y /= len;
      z /= len;
    } else {
      const w1 = Math.sin((1 - t) * omega) / sinOmega;
      const w2 = Math.sin(t * omega) / sinOmega;
      x = w1 * p1x + w2 * p2x;
      y = w1 * p1y + w2 * p2y;
      z = w1 * p1z + w2 * p2z;
    }

    const latDeg = Math.atan2(z, Math.hypot(x, y)) * toDeg;
    const lonDeg = Math.atan2(y, x) * toDeg;
    const mdem = sampleCachedMdemElevationMeters(latDeg, lonDeg);
    const elevationMeters =
      mdem !== null && Number.isFinite(mdem) ? mdem : sampleElevationAt(lonDeg, latDeg);

    out.push({
      distanceMeters: totalDistanceMeters * t,
      elevationMeters,
      latDeg,
      lonDeg,
      source: mdem !== null && Number.isFinite(mdem) ? 'MDEM200M' : 'MOLA',
    });
  }
  return out;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallbackValue: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(fallbackValue), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      () => {
        window.clearTimeout(timer);
        resolve(fallbackValue);
      }
    );
  });
}

interface HybridTerrainOptions {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Cesium: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  marsTilingScheme: any;
  molaRasterPromise: Promise<void>;
  isMolaFailed: () => boolean;
  onTileStart: () => void;
  onTileEnd: () => void;
}

/**
 * Hybrid Cesium TerrainProvider:
 *  - Streams real 200 m/px MOLA+HRSC blend MDEM200M LERC tiles for levels 0..7 when online
 *  - Falls back instantaneously to the bundled 16-bit MOLA MEGDR heightfield when offline
 *    or if an upstream MDEM tile times out.
 */
export function createMarsHybridTerrainProvider({
  Cesium,
  marsTilingScheme,
  molaRasterPromise,
  isMolaFailed,
  onTileStart,
  onTileEnd,
}: HybridTerrainOptions) {
  const errorEvent = new Cesium.Event();
  const credit = new Cesium.Credit('USGS Astrogeology MDEM200M (MOLA + HRSC) · NASA PDS MEGDR');

  // Warm level 0 & 1 global MDEM200M tiles in the background so synchronous queries upgrade ASAP
  void prefetchMdemBaseTiles();

  return {
    ready: true,
    readyPromise: Promise.resolve(true),
    tilingScheme: marsTilingScheme,
    errorEvent,
    credit,
    hasWaterMask: false,
    hasVertexNormals: false,
    availability: undefined,
    skirtHeight: MOLA_SKIRT_HEIGHT_METERS,
    getTileDataAvailable(_x: number, _y: number, level: number) {
      return level <= MOLA_MAX_LEVEL;
    },
    getLevelMaximumGeometricError(level: number) {
      return (
        Cesium.TerrainProvider.getEstimatedLevelZeroGeometricErrorForAHeightmap(
          marsTilingScheme.ellipsoid,
          MOLA_TILE_SIZE,
          marsTilingScheme.getNumberOfXTilesAtLevel(0)
        ) /
        (1 << level)
      );
    },
    requestTileGeometry(x: number, y: number, level: number) {
      if (level > MOLA_MAX_LEVEL || isMolaFailed()) return undefined;
      onTileStart();
      return (async () => {
        try {
          await molaRasterPromise;
          if (isMolaFailed()) return undefined;

          const mdemSet =
            level <= MDEM_NATIVE_MAX_LEVEL
              ? await withTimeout(
                  fetchMdemTileWithBorders(level, x, y),
                  MDEM_FETCH_TIMEOUT_MS,
                  null
                )
              : null;

          const rectangle = marsTilingScheme.tileXYToRectangle(x, y, level);
          const heights = new Float32Array(MOLA_TILE_SIZE * MOLA_TILE_SIZE);

          for (let row = 0; row < MOLA_TILE_SIZE; row += 1) {
            const v = row / (MOLA_TILE_SIZE - 1);
            const latitudeDeg = Cesium.Math.toDegrees(
              rectangle.north - v * (rectangle.north - rectangle.south)
            );
            const rowOffset = row * MOLA_TILE_SIZE;

            for (let col = 0; col < MOLA_TILE_SIZE; col += 1) {
              const u = col / (MOLA_TILE_SIZE - 1);
              if (mdemSet) {
                heights[rowOffset + col] = sampleStitchedMdemUv(mdemSet, u, v);
              } else {
                const longitudeDeg = Cesium.Math.toDegrees(
                  rectangle.west + u * (rectangle.east - rectangle.west)
                );
                heights[rowOffset + col] = sampleBestElevationMeters(latitudeDeg, longitudeDeg);
              }
            }
          }

          const terrainData = new Cesium.HeightmapTerrainData({
            buffer: heights,
            width: MOLA_TILE_SIZE,
            height: MOLA_TILE_SIZE,
            childTileMask: level < MOLA_MAX_LEVEL ? 15 : 0,
            structure: {
              elementMultiplier: 1,
              lowestEncodedHeight: -10_000,
              highestEncodedHeight: 25_000,
            },
          });
          const createMesh = terrainData.createMesh.bind(terrainData);
          terrainData.createMesh = (options: Record<string, unknown>) =>
            createMesh({ ...options, skirtHeight: MOLA_SKIRT_HEIGHT_METERS });
          return terrainData;
        } finally {
          onTileEnd();
        }
      })();
    },
  };
}
