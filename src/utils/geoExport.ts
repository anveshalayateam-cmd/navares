import { MarsTarget } from '../data/marsData';
import { MarsGeoJsonCollection, MarsGeoJsonFeature } from '../globe/marsLayerTypes';
import { ElevationProfileSample } from '../globe/marsTerrainProvider';
import { MeasureResult } from '../components/MeasureToolOverlay';
import { SiteAnalysisResult } from './marsWaterModel';

export function triggerTextDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportProfileToCsv(
  samples: ElevationProfileSample[],
  label = 'mars-profile'
): void {
  const header = 'distance_m,lat_deg_areocentric,lon_deg_east,elevation_m_aeroid,dem_source\n';
  const rows = samples
    .map(
      (s) =>
        `${s.distanceMeters.toFixed(1)},${s.latDeg.toFixed(6)},${s.lonDeg.toFixed(6)},${s.elevationMeters.toFixed(2)},${s.source}`
    )
    .join('\n');
  triggerTextDownload(`${label}.csv`, header + rows, 'text/csv;charset=utf-8');
}

export function buildMarsWorkspaceGeoJson({
  customPins,
  measureResult,
  siteResult,
}: {
  customPins: MarsTarget[];
  measureResult: MeasureResult | null;
  siteResult: SiteAnalysisResult | null;
}): MarsGeoJsonCollection {
  const features: MarsGeoJsonFeature[] = [];

  for (const pin of customPins) {
    features.push({
      type: 'Feature',
      properties: {
        id: pin.id,
        name: pin.name,
        kind: 'custom-pin',
        elevation_m_aeroid: pin.elevationMeters,
        radiation: pin.surfaceRadiation,
        datum: 'Mars IAU_2015 / MOLA Aeroid',
      },
      geometry: {
        type: 'Point',
        coordinates: [pin.longitude, pin.latitude, pin.elevationMeters],
      },
    });
  }

  if (measureResult) {
    features.push({
      type: 'Feature',
      properties: {
        kind: 'measurement-transect',
        surface_distance_m: Number(measureResult.surfaceDistanceMeters.toFixed(2)),
        elevation_delta_m: Number(measureResult.elevationDeltaMeters.toFixed(2)),
        datum: 'Mars IAU_2015 / MOLA Aeroid',
      },
      geometry: {
        type: 'LineString',
        coordinates: [
          [measureResult.pointA.lonDeg, measureResult.pointA.latDeg, measureResult.pointA.elevMeters],
          [measureResult.pointB.lonDeg, measureResult.pointB.latDeg, measureResult.pointB.elevMeters],
        ],
      },
    });
  }

  if (siteResult?.vertices && siteResult.vertices.length >= 3) {
    const ring = siteResult.vertices.map((v) => [v.lonDeg, v.latDeg]);
    ring.push([siteResult.vertices[0].lonDeg, siteResult.vertices[0].latDeg]);
    features.push({
      type: 'Feature',
      properties: {
        kind: 'site-analysis-roi',
        area_km2: Number(siteResult.areaKm2.toFixed(3)),
        mean_elevation_m: Number(siteResult.elevation.meanMeters.toFixed(1)),
        mean_slope_deg: Number(siteResult.elevation.meanSlopeDeg.toFixed(2)),
        mean_water_wt_pct: Number(siteResult.water.meanWtPct.toFixed(2)),
        mean_radiation_msv_day: Number(siteResult.radiation.meanMsVDay.toFixed(3)),
        habitability_score_modeled: siteResult.habitability.overallScore,
        datum: 'Mars IAU_2015 / MOLA Aeroid',
      },
      geometry: {
        type: 'Polygon',
        coordinates: [ring],
      },
    });
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

export function parseUploadedGeoJson(rawText: string): MarsGeoJsonCollection {
  const parsed = JSON.parse(rawText) as unknown;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('File is not valid JSON.');
  }
  const obj = parsed as { type?: string; features?: unknown[]; geometry?: unknown };
  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    return parsed as MarsGeoJsonCollection;
  }
  if (obj.type === 'Feature' && obj.geometry) {
    return {
      type: 'FeatureCollection',
      features: [parsed as MarsGeoJsonFeature],
    };
  }
  throw new Error('Expected a GeoJSON FeatureCollection or Feature.');
}

export function buildMarsCitationText(target: MarsTarget, latDeg: number, lonDeg: number): string {
  const latStr = `${Math.abs(latDeg).toFixed(4)}°${latDeg >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(lonDeg).toFixed(4)}°${lonDeg >= 0 ? 'E' : 'W'}`;
  return `${target.name} (${target.region}; ${latStr}, ${lonStr}, areocentric planetocentric east-longitude frame, MOLA aeroid datum). Data sources: USGS/IAU Gazetteer of Planetary Nomenclature; NASA Mars Trek / Viking MDIM 2.1 (232 m/px); Caltech Murray Lab MRO CTX (~5 m/px); NASA MGS MOLA MEGDR / USGS MDEM200M. Accessed via ILoveMars Explorer.`;
}
