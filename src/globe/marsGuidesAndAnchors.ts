import { MARS_CONSTANTS } from '../data/marsData';
import { ScaleAnchorId } from './marsLayerTypes';

export interface GuidedTourStop {
  id: string;
  title: string;
  subtitle: string;
  narrative: string;
  targetId?: string;
  latDeg: number;
  lonDeg: number;
  altMeters: number;
  headingDeg: number;
  tiltDeg: number;
}

export interface GuidedTour {
  id: string;
  title: string;
  durationLabel: string;
  summary: string;
  accentColor: string;
  stops: GuidedTourStop[];
}

export const GUIDED_TOURS: GuidedTour[] = [
  {
    id: 'olympus-climb',
    title: 'Olympus Mons: Rim to Caldera',
    durationLabel: '3 stops',
    summary: 'Ascend the 8 km basal scarp across broad shield lava flows to the six nested calderas.',
    accentColor: '#F59E0B',
    stops: [
      {
        id: 'olympus-scarp',
        title: '1. The 8 km Basal Escarpment',
        subtitle: '18.6°N, 138.0°W · Aureole & Scarp',
        narrative:
          'Unlike Earth’s steep stratovolcanoes, Olympus Mons rises over a 600 km base — almost the width of France — ringed by cliffs taller than Mount Everest.',
        targetId: 'olympus-mons',
        latDeg: 19.6,
        lonDeg: -138.5,
        altMeters: 185000,
        headingDeg: 112,
        tiltDeg: 58,
      },
      {
        id: 'olympus-flank',
        title: '2. Broad Shield Lava Apron',
        subtitle: '18.5°N, 135.4°W · 5° Average Slope',
        narrative:
          'Mars lacks moving tectonic plates, so a single mantle hotspot poured fluid basaltic lava in the same place for hundreds of millions of years.',
        latDeg: 18.5,
        lonDeg: -135.4,
        altMeters: 95000,
        headingDeg: 85,
        tiltDeg: 52,
      },
      {
        id: 'olympus-caldera',
        title: '3. Summit Caldera Complex',
        subtitle: '18.65°N, 133.8°W · +21.2 km Datum',
        narrative:
          'Six overlapping collapse craters crown the summit at 21.2 km above Mars datum. At this height, atmospheric pressure is less than 10% of the lowlands.',
        targetId: 'olympus-mons',
        latDeg: 18.65,
        lonDeg: -133.8,
        altMeters: 48000,
        headingDeg: 25,
        tiltDeg: 45,
      },
    ],
  },
  {
    id: 'valles-rift',
    title: 'Valles Marineris: The Grand Rift',
    durationLabel: '3 stops',
    summary: 'Fly through a 4,000 km tectonic canyon system that would span the continental United States.',
    accentColor: '#FB923C',
    stops: [
      {
        id: 'noctis-maze',
        title: '1. Noctis Labyrinths Headwaters',
        subtitle: '7.0°S, 96.0°W · Fractured Plateau',
        narrative:
          'The Tharsis volcanic bulge stretched Mars’s crust until it tore open into intersecting graben valleys at the western head of the canyon system.',
        targetId: 'noctis-labyrinths',
        latDeg: -7.0,
        lonDeg: -96.0,
        altMeters: 220000,
        headingDeg: 95,
        tiltDeg: 56,
      },
      {
        id: 'melas-floor',
        title: '2. Melas Chasma Deep Basin',
        subtitle: '10.4°S, 73.6°W · 9 km Canyon Relief',
        narrative:
          'At its deepest trough, Melas Chasma drops nearly 9 km below the surrounding plateau — roughly five times deeper than Earth’s Grand Canyon.',
        targetId: 'valles-marineris',
        latDeg: -10.4,
        lonDeg: -73.6,
        altMeters: 120000,
        headingDeg: 100,
        tiltDeg: 62,
      },
      {
        id: 'capri-outflow',
        title: '3. Eastern Outflow Channels',
        subtitle: '13.5°S, 49.0°W · Ancient Floodways',
        narrative:
          'Catastrophic groundwater outbursts carved streamlined teardrop islands and massive chaotic terrain draining northward toward Chryse Planitia.',
        latDeg: -13.5,
        lonDeg: -49.0,
        altMeters: 240000,
        headingDeg: 55,
        tiltDeg: 50,
      },
    ],
  },
  {
    id: 'jezero-delta',
    title: 'Jezero Crater: Ancient Lake & Delta',
    durationLabel: '3 stops',
    summary: 'Follow Perseverance’s path from landing ellipse to the western clay-bearing river fan.',
    accentColor: '#38BDF8',
    stops: [
      {
        id: 'jezero-overview',
        title: '1. Paleolake Basin & Inlet Valley',
        subtitle: '18.38°N, 77.58°E · 45 km Impact Crater',
        narrative:
          'Around 3.7 billion years ago, Neretva Vallis breached Jezero’s western rim and fed a standing lake that exited through an eastern outflow channel.',
        targetId: 'perseverance',
        latDeg: 18.42,
        lonDeg: 77.52,
        altMeters: 52000,
        headingDeg: 295,
        tiltDeg: 48,
      },
      {
        id: 'jezero-delta-front',
        title: '2. Western River Delta Scarp',
        subtitle: '18.49°N, 77.41°E · HiRISE 25 cm/px',
        narrative:
          'Zooming in reveals inverted channel ridges and fine-grained mudstones—prime targets for preserving ancient biosignatures.',
        latDeg: 18.49,
        lonDeg: 77.41,
        altMeters: 9500,
        headingDeg: 310,
        tiltDeg: 58,
      },
      {
        id: 'jezero-percy',
        title: '3. Perseverance Traverse Corridor',
        subtitle: '18.44°N, 77.45°E · Octavia E. Butler Site',
        narrative:
          'Switch to Ground View or Study Lab to inspect local elevation profiles, crater-rim slopes, and Odyssey hydration along the rover’s climb.',
        targetId: 'perseverance',
        latDeg: 18.4447,
        lonDeg: 77.4508,
        altMeters: 6500,
        headingDeg: 280,
        tiltDeg: 54,
      },
    ],
  },
  {
    id: 'polar-ice',
    title: 'Korolev & North Polar Layered Ice',
    durationLabel: '2 stops',
    summary: 'Inspect perennial water-ice reservoirs preserving millions of years of Martian climate cycles.',
    accentColor: '#67E8F9',
    stops: [
      {
        id: 'korolev-stop',
        title: '1. Korolev Crater Cold Trap',
        subtitle: '72.77°N, 164.5°E · 82 km Crater',
        narrative:
          'A 1.8 km-thick dome of pure water ice sits permanently inside Korolev Crater because cold dense air sinks over the ice, shielding it from summer sublimation.',
        targetId: 'korolev-crater',
        latDeg: 72.77,
        lonDeg: 164.5,
        altMeters: 95000,
        headingDeg: 15,
        tiltDeg: 52,
      },
      {
        id: 'chasma-boreale',
        title: '2. Planum Boreum Spiral Troughs',
        subtitle: '83.5°N, 15.0°E · North Polar Cap',
        narrative:
          'Katabatic winds carve huge spiral troughs into alternating layers of water ice and dust, topped each winter by a seasonal CO2 frost blanket.',
        targetId: 'north-polar-cap',
        latDeg: 83.5,
        lonDeg: 15.0,
        altMeters: 750000,
        headingDeg: 0,
        tiltDeg: 35,
      },
    ],
  },
];

export interface ScaleAnchorSpec {
  id: ScaleAnchorId;
  name: string;
  subtitle: string;
  spanLabel: string;
  /** Approximate polygon vertices in local km (eastKm, northKm) relative to anchor center */
  shapeKm: Array<[number, number]>;
}

export const SCALE_ANCHORS: ScaleAnchorSpec[] = [
  {
    id: 'india',
    name: 'India (True Scale)',
    subtitle: '3.29M km² · 3,214 km N–S × 2,933 km E–W',
    spanLabel: '~3,214 km tall',
    shapeKm: [
      [-150, 1580],
      [180, 1450],
      [110, 1020],
      [420, 720],
      [960, 620],
      [1440, 820],
      [1480, 510],
      [1140, 290],
      [880, 40],
      [560, -280],
      [180, -680],
      [-50, -1480],
      [-280, -1120],
      [-540, -340],
      [-760, 220],
      [-1150, 310],
      [-1140, 540],
      [-860, 880],
      [-480, 1280],
      [-150, 1580],
    ],
  },
  {
    id: 'maharashtra',
    name: 'Maharashtra (True Scale)',
    subtitle: '307,713 km² · ~800 km E–W × 700 km N–S',
    spanLabel: '~800 km wide',
    shapeKm: [
      [-390, 210],
      [-220, 340],
      [90, 330],
      [390, 270],
      [420, 60],
      [310, -140],
      [110, -180],
      [-140, -340],
      [-340, -320],
      [-380, -40],
      [-390, 210],
    ],
  },
  {
    id: 'california',
    name: 'California (True Scale)',
    subtitle: '423,970 km² · ~1,240 km N–S',
    spanLabel: '~1,240 km tall',
    shapeKm: [
      [-310, 610],
      [-80, 610],
      [-80, 310],
      [280, -190],
      [260, -560],
      [70, -580],
      [-150, -360],
      [-280, -40],
      [-340, 320],
      [-310, 610],
    ],
  },
  {
    id: 'uk',
    name: 'Great Britain (True Scale)',
    subtitle: '209,331 km² · ~970 km N–S',
    spanLabel: '~970 km tall',
    shapeKm: [
      [-90, 480],
      [40, 450],
      [100, 260],
      [180, 20],
      [210, -210],
      [140, -360],
      [-220, -440],
      [-140, -240],
      [-170, -20],
      [-120, 220],
      [-90, 480],
    ],
  },
  {
    id: 'grand-canyon',
    name: 'Grand Canyon Corridor',
    subtitle: '446 km long × ~29 km max width',
    spanLabel: '446 km × 29 km',
    shapeKm: [
      [-223, 18],
      [-120, 26],
      [0, 12],
      [120, 28],
      [223, 14],
      [223, -14],
      [120, -4],
      [0, -18],
      [-120, -6],
      [-223, -18],
      [-223, 18],
    ],
  },
  {
    id: 'himalaya',
    name: 'Himalayan Arc (2,400 km)',
    subtitle: '~2,400 km arc · 250 km width',
    spanLabel: '2,400 km arc',
    shapeKm: [
      [-1150, 320],
      [-600, 140],
      [0, -20],
      [600, -110],
      [1150, -40],
      [1120, -260],
      [580, -330],
      [0, -240],
      [-620, -80],
      [-1180, 110],
      [-1150, 320],
    ],
  },
];

/**
 * Projects a local kilometer polygon onto Mars's mean radius ellipsoid centered at (centerLat, centerLon).
 */
export function projectScaleAnchorToMars(
  anchor: ScaleAnchorSpec,
  centerLatDeg: number,
  centerLonDeg: number
): Array<[number, number]> {
  const rMeters = MARS_CONSTANTS.EQUATORIAL_RADIUS;
  const clampedLat = Math.max(-72, Math.min(72, centerLatDeg));
  const cosLat = Math.max(0.25, Math.cos((clampedLat * Math.PI) / 180));
  const radToDeg = 180 / Math.PI;

  return anchor.shapeKm.map(([eastKm, northKm]) => {
    const dLat = ((northKm * 1000) / rMeters) * radToDeg;
    const dLon = ((eastKm * 1000) / (rMeters * cosLat)) * radToDeg;
    const lon = ((((centerLonDeg + dLon + 180) % 360) + 360) % 360) - 180;
    const lat = Math.max(-89, Math.min(89, clampedLat + dLat));
    return [lon, lat];
  });
}

/**
 * Modeled paleo-shoreline hypothesis overlays (clearly tagged as interpretations, not observations).
 */
export const HYPOTHESIS_ZONES: Array<{
  id: string;
  name: string;
  tag: string;
  colorHex: string;
  ringLonLat: Array<[number, number]>;
}> = [
  {
    id: 'oceanus-borealis-model',
    name: 'Oceanus Borealis Hypothesis (~−3,760 m Deuteronilus Contact)',
    tag: 'MODEL / HYPOTHESIS',
    colorHex: '#38BDF8',
    ringLonLat: [
      [-180, 35],
      [-150, 28],
      [-125, 34],
      [-105, 42],
      [-80, 48],
      [-55, 38],
      [-35, 28],
      [-10, 36],
      [15, 44],
      [45, 42],
      [75, 36],
      [105, 38],
      [135, 32],
      [160, 29],
      [180, 35],
    ],
  },
  {
    id: 'hellas-paleolake-model',
    name: 'Hellas Paleolake Basin Contour (−5,800 m Model)',
    tag: 'MODEL / HYPOTHESIS',
    colorHex: '#818CF8',
    ringLonLat: [
      [54, -34],
      [68, -31],
      [84, -34],
      [90, -43],
      [84, -52],
      [68, -54],
      [54, -50],
      [49, -42],
      [54, -34],
    ],
  },
];

export interface GroundViewSite {
  targetId: string;
  name: string;
  mission: string;
  locationLabel: string;
  panoramaUrl: string;
  credit: string;
  description: string;
  headingMarkers: Array<{ azimuthDeg: number; label: string }>;
}

export const GROUND_VIEW_SITES: GroundViewSite[] = [
  {
    targetId: 'perseverance',
    name: 'Jezero Crater — Delta Front',
    mission: 'NASA Mars 2020 Perseverance',
    locationLabel: '18.44°N, 77.45°E · −2,570 m datum',
    panoramaUrl:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3c/PIA24430-MarsPerseveranceRover-MastcamZ-360Panorama-20210224.jpg/2560px-PIA24430-MarsPerseveranceRover-MastcamZ-360Panorama-20210224.jpg',
    credit: 'NASA / JPL-Caltech / ASU / MSSS (PIA24430 Mastcam-Z)',
    description:
      '360° surface mosaic from Jezero Crater showing dark basaltic regolith, wind-sculpted ripples, and the eroded western river delta scarp on the horizon.',
    headingMarkers: [
      { azimuthDeg: 0, label: 'North Rim' },
      { azimuthDeg: 75, label: 'Outflow Channel' },
      { azimuthDeg: 185, label: 'Belva Crater' },
      { azimuthDeg: 295, label: 'Western Delta Scarp' },
    ],
  },
  {
    targetId: 'curiosity',
    name: 'Gale Crater — Mount Sharp Foothills',
    mission: 'NASA MSL Curiosity',
    locationLabel: '4.59°S, 137.44°E · −4,500 m datum',
    panoramaUrl:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/d/dc/PIA23623-MarsCuriosityRover-GlenTorridon-20200304.jpg/2560px-PIA23623-MarsCuriosityRover-GlenTorridon-20200304.jpg',
    credit: 'NASA / JPL-Caltech / MSSS (PIA23623 Glen Torridon)',
    description:
      'Panoramic view across the clay-bearing Glen Torridon trough toward the stratified sulfate slopes of Aeolis Mons (Mount Sharp).',
    headingMarkers: [
      { azimuthDeg: 15, label: 'Gale North Rim' },
      { azimuthDeg: 140, label: 'Aeolis Mons (Mt. Sharp)' },
      { azimuthDeg: 245, label: 'Vera Rubin Ridge' },
      { azimuthDeg: 320, label: 'Peace Vallis Fan' },
    ],
  },
  {
    targetId: 'opportunity',
    name: 'Endeavour Crater Rim — Perseverance Valley',
    mission: 'NASA MER-B Opportunity',
    locationLabel: '1.95°S, 354.47°E · −1,400 m datum',
    panoramaUrl:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/6/6f/PIA22224-MarsOpportunityRover-PerseveranceValley-20180223.jpg/2560px-PIA22224-MarsOpportunityRover-PerseveranceValley-20180223.jpg',
    credit: 'NASA / JPL-Caltech / Cornell / ASU (PIA22224)',
    description:
      'Pancam mosaic looking down Perseverance Valley carved into the western rim of 22 km Endeavour Crater.',
    headingMarkers: [
      { azimuthDeg: 30, label: 'Meridiani Plains' },
      { azimuthDeg: 110, label: 'Endeavour Basin' },
      { azimuthDeg: 230, label: 'Cape Tribulation' },
    ],
  },
  {
    targetId: 'viking-1',
    name: 'Chryse Planitia — Viking 1 Site',
    mission: 'NASA Viking Lander 1',
    locationLabel: '22.27°N, 47.95°W · −3,627 m datum',
    panoramaUrl:
      'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c4/Viking_1_lander_panorama.jpg/2560px-Viking_1_lander_panorama.jpg',
    credit: 'NASA / JPL (Viking 1 Lander Camera)',
    description:
      'Historic 1976 surface panorama across boulder-strewn Chryse Planitia outflow plains.',
    headingMarkers: [
      { azimuthDeg: 45, label: 'Big Joe Boulder' },
      { azimuthDeg: 190, label: 'Chryse Dune Field' },
      { azimuthDeg: 310, label: 'Yorktown Ridge' },
    ],
  },
];
