import type { ReactNode } from 'react';

export interface DataAttributionItem {
  title: string;
  description: ReactNode;
}

export const DATA_ATTRIBUTIONS: DataAttributionItem[] = [
  {
    title: 'Optical Surface Imagery',
    description: (
      <>
        NASA Mars Trek / Viking Orbiter MDIM 2.1 Colorized Global Mosaic (
        <span className="font-mono-tabular text-slate-200">232m/px</span>) —{' '}
        <em className="text-slate-300">NASA / JPL / USGS Astrogeology / Esri</em>.
      </>
    ),
  },
  {
    title: 'High-Resolution Orbital Detail',
    description: (
      <>
        High-Resolution Orbital Detail: Bruce Murray Laboratory for Planetary Visualization
        (Caltech) / NASA MRO CTX Global Mosaic (
        <span className="font-mono-tabular text-slate-200">~5 m/px</span>,{' '}
        <span className="font-mono-tabular text-slate-200">murray-lab.caltech.edu/CTX/</span>)
        and selective close-range NASA Mars Trek / MRO HiRISE site mosaics (
        <span className="font-mono-tabular text-slate-200">~0.25 m/px</span> over Jezero, Gale,
        Meridiani, Columbia Hills, Elysium, Ares Vallis, Vastitas Borealis, Chryse, and Utopia) —{' '}
        <em className="text-slate-300">
          NASA / JPL / MSSS / University of Arizona / Caltech Murray Lab
        </em>
        .
      </>
    ),
  },
  {
    title: 'Martian Atmospheric Cloud Layer (AI-Generated Procedural)',
    description: (
      <>
        Global translucent water-ice and aerosol cloud veil (always present, slightly dim) —
        invisible straight-on while emerging smoothly along planetary edges and horizons — is
        procedurally generated with AI assistance, inspired by orbital photography from{' '}
        <em className="text-slate-300">
          ESA Rosetta OSIRIS, ESA Mars Express (VMC/HRSC) &amp; NASA MRO (MARCI)
        </em>
        .
      </>
    ),
  },
  {
    title: '3D Mars Topography (MOLA MEGDR) & Magnetic Field',
    description: (
      <>
        3D terrain elevations use the bundled single-channel 16-bit MOLA MEGDR raster (
        <span className="font-mono-tabular text-slate-200">5760×2880</span>) derived from the
        Mars Global Surveyor Mars Orbiter Laser Altimeter, decoded directly from the lossless PNG
        heightfield and paired with site-geology boulder/regolith micro-relief at close surface
        zoom. Magnetic anomaly overlays use NASA MGS data —{' '}
        <em className="text-slate-300">NASA GSFC MOLA / USGS Astrogeology Science Center</em>.
      </>
    ),
  },
  {
    title: 'NASA SWIM Project (Subsurface Water Ice Mapping)',
    description: (
      <>
        Radar, neutron, and thermal-inertia mapping of shallow buried Martian water-ice sheets —{' '}
        <em className="text-slate-300">Planetary Science Institute / NASA JPL</em>.
      </>
    ),
  },
  {
    title: 'NASA 2001 Mars Odyssey Water & Hydrogen Distribution (GRS / NS)',
    description: (
      <>
        Site habitability water-availability evaluation uses official calibrated 5°×5° smoothed
        Gamma-Ray Spectrometer <span className="font-mono-tabular text-slate-200">H₂O</span>{' '}
        concentrations (wt% &amp; 1σ uncertainties) from{' '}
        <span className="font-mono-tabular text-slate-200">ODY-M-GRS-5-ELEMENTS-V1.0</span>{' '}
        (Boynton et al., <em>J. Geophys. Res.</em> 2007,{' '}
        <a
          href="https://doi.org/10.1029/2007JE002887"
          target="_blank"
          rel="noreferrer"
          className="text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
        >
          doi:10.1029/2007JE002887
        </a>
        ) paired with Odyssey Neutron Spectrometer epithermal neutron flux (
        <span className="font-mono-tabular text-slate-200">urn:nasa:pds:odyssey_grs_special</span>,
        Feldman et al., <em>Science</em> 2002) for global and polar Water-Equivalent Hydrogen (WEH)
        mapping — <em className="text-slate-300">NASA PDS Geosciences Node / Washington Univ. in St. Louis</em>.
      </>
    ),
  },
  {
    title: 'USGS Planetary Nomenclature & Mars Crater Database',
    description: (
      <>
        Standardized Martian feature coordinates, delta basins, lava-tube skylights, and crater
        catalogs — <em className="text-slate-300">USGS Astrogeology Science Center / IAU</em>.
        Selected named-feature footprints use the Gazetteer’s approximate WKT outlines, not geologic perimeters.
      </>
    ),
  },
  {
    title: 'ESA Planetary Science Archive (PSA) & ISRO ISSDC',
    description: (
      <>
        Mars Express, ExoMars TGO, Schiaparelli EDM, and Mangalyaan (Mars Orbiter Mission) orbital
        and atmospheric datasets — <em className="text-slate-300">ESA PSA / ISRO ISSDC</em>.
      </>
    ),
  },
  {
    title: 'Surface Radiation Calibration',
    description: (
      <>
        Curiosity Rover Radiation Assessment Detector (MSL RAD) &amp; atmospheric column shielding
        models — <em className="text-slate-300">NASA / JPL-Caltech / SwRI</em>.
      </>
    ),
  },
  {
    title: 'Thermal & Weather Telemetry',
    description: (
      <>
        Curiosity (REMS), Perseverance (MEDA), and InSight Mars Weather Data —{' '}
        <em className="text-slate-300">NASA / JPL-Caltech / CAB</em>.
      </>
    ),
  },
  {
    title: 'NASA MGS TES Surface Temperature Retrievals',
    description: (
      <>
        Seasonal daytime grid uses quality-screened, recalibrated nadir surface-temperature retrievals
        from Mars Global Surveyor TES, converted from kelvin and binned by solar longitude. The
        composite uses 12 selected archive orbit files; it is not live weather or a complete global
        climatology. Transparent areas mark cells with no valid retrievals. Dataset: Pankine et al.,
        NASA PDS Atmospheres Node, DOI{' '}
        <a
          href="https://doi.org/10.17189/xhqz-zw13"
          target="_blank"
          rel="noreferrer"
          className="text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
        >
          10.17189/xhqz-zw13
        </a>
        .
      </>
    ),
  },
  {
    title: 'Loading Screen Mars Image — AI-Generated Illustration',
    description: (
      <>
        AI-generated artistic depiction of Mars used as the loading-screen background. This
        image is synthetic and illustrative; it is not a real photograph, official mission
        image, or direct observation of Mars. It should not be interpreted as scientifically
        verified imagery or as an accurate record of actual surface conditions.
      </>
    ),
  },
  {
    title: '3D Spacecraft, Rover & Lander Models (glTF / GLB)',
    description: (
      <>
        Interactive close-up 3D models of Martian orbiters (MRO, MAVEN, Mars Odyssey, MGS, Mars
        Express, ExoMars TGO, UAE Hope, Tianwen-1, Mangalyaan, Viking, Mariner 9, MarCO, MMX,
        MSR-ERO) and surface craft (Perseverance, Curiosity, Ingenuity, Zhurong, Pathfinder &amp;
        Sojourner, Spirit, Opportunity, InSight, Phoenix, Viking 1/2, Mars 3) are streamed from{' '}
        <a
          href="https://eyes.nasa.gov/"
          target="_blank"
          rel="noreferrer"
          className="text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
        >
          NASA&apos;s Eyes on the Solar System
        </a>{' '}
        and{' '}
        <a
          href="https://github.com/Sara-Managed-Projects/space-radar"
          target="_blank"
          rel="noreferrer"
          className="text-cyan-300 underline underline-offset-2 hover:text-cyan-200"
        >
          Space Radar (MIT)
        </a>{' '}
        — <em className="text-slate-300">NASA / JPL-Caltech / ESA / CNSA / MBRSC / ISRO / JAXA</em>.
      </>
    ),
  },
  {
    title: 'Mission Photography',
    description: (
      <>
        Official public-domain rover &amp; spacecraft imagery —{' '}
        <em className="text-slate-300">
          NASA / JPL-Caltech / MSSS / ESA / CNSA / Wikimedia Commons
        </em>
        .
      </>
    ),
  },
  {
    title: 'VHF/UHF Surface Radio Propagation & Terrain LOS Model',
    description: (
      <>
        400 MHz free-space path loss, Martian planetary horizon curvature, MOLA knife-edge ridge
        diffraction, and autonomous rover/orbiter UHF emergency relay repeaters for non-GPS surface
        direction finding.
      </>
    ),
  },
  {
    title: '3D Globe Engine',
    description: (
      <>
        Powered by open-source <em className="text-slate-300">CesiumJS</em>.
      </>
    ),
  },
  {
    title: 'Background Starfield',
    description: (
      <>
        Background Starfield: Hipparcos / Tycho-2 astronomical star catalog data (NASA/Goddard SVS
        / CesiumJS).
      </>
    ),
  },
];

export function AboutSectionsContent() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <h3 className="font-display text-base font-bold text-white">
          Interplanetary Survival Guide: Martian Map
        </h3>
        <p className="text-xs sm:text-[13px] leading-relaxed text-slate-200">
          Built for the{' '}
          <span className="font-semibold text-orange-300">
            NASA International Space Apps Challenge
          </span>
          . An interactive 3D Martian globe and survival navigation atlas designed to
          help astronauts and researchers explore landing sites, monitor radiation and
          thermal hazards, and plan safe surface traverses.
        </p>
      </div>

      <div className="rounded-xl border border-amber-400/30 bg-amber-500/[0.08] p-4 space-y-1.5 backdrop-blur-md">
        <h3 className="text-xs font-semibold text-amber-300">
          Original Survival Innovation: Surface RDF Beacon &amp; Rover Relay
        </h3>
        <p className="text-xs sm:text-[13px] leading-relaxed text-slate-200">
          Because Mars lacks both a global GPS constellation and a planetary magnetic
          compass field, this project introduces an original{' '}
          <strong className="font-semibold text-white">
            Astronaut Surface Radio Direction-Finding (RDF) Landing Beacon &amp;
            Detachable Spacesuit Remote
          </strong>{' '}
          designed by <span className="font-semibold text-white">Jatin Kumar</span> and{' '}
          <span className="font-semibold text-white">Raunak Kumar</span> for the NASA
          Space Apps Challenge — enabling lost astronauts to home in through dust
          storms via dual-antenna VHF/UHF bearings and automatic rover/orbiter relays.
        </p>
      </div>

      <div className="border-t border-white/10 pt-4 space-y-1.5">
        <h3 className="text-xs font-semibold tracking-wide text-slate-300">
          Developers
        </h3>
        <p className="text-xs sm:text-[13px] leading-relaxed text-slate-200">
          Created by three high school students:{' '}
          <span className="font-semibold text-white">Jatin Kumar</span>,{' '}
          <span className="font-semibold text-white">Raunak Kumar</span>, and{' '}
          <span className="font-semibold text-white">Jasraj Singh</span>.
        </p>
      </div>

      <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/[0.08] p-4 space-y-1.5 backdrop-blur-md">
        <h3 className="text-xs font-semibold text-cyan-300">
          AI Assistance &amp; Tool Disclosure (NASA Space Apps Compliance)
        </h3>
        <p className="text-xs sm:text-[13px] leading-relaxed text-slate-200">
          Developed with the assistance of AI tools — including{' '}
          <strong className="font-semibold text-white">Google AI Studio (Gemini)</strong>,{' '}
          <strong className="font-semibold text-white">Manus</strong>,{' '}
          <strong className="font-semibold text-white">OpenHands</strong>,{' '}
          <strong className="font-semibold text-white">Google AI</strong>,{' '}
          <strong className="font-semibold text-white">ChatGPT</strong>, and{' '}
          <strong className="font-semibold text-white">Grok</strong> — used for code
          architecture, CesiumJS geospatial debugging, dataset structuring, UI
          refinement, and shader/lighting adjustments.
        </p>
      </div>
    </div>
  );
}

export function DataSourcesSectionsContent() {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-400/30 bg-amber-500/[0.08] p-4 space-y-2 backdrop-blur-md">
        <div className="text-xs font-semibold text-amber-300 mb-1">
          Scientific Scale Note
        </div>
        <p className="text-xs sm:text-[13px] leading-relaxed text-amber-100/95">
          Note: 3D models of rovers, landers, and orbiting satellites are dynamically
          enlarged relative to planetary scale at orbital and regional distances for
          visual clarity, smoothly transitioning toward true{' '}
          <span className="font-mono-tabular font-semibold text-amber-200">1:1</span>{' '}
          physical proportions at close surface zoom.
        </p>
        <p className="text-xs sm:text-[13px] leading-relaxed text-amber-100/95">
          Disclaimer: 3D terrain relief runs at 1:1 planetary scale with procedurally
          synthesized boulder/regolith micro-texture below orbital limits; surface
          markers are visual approximations for mission planning and may differ from
          local spacecraft telemetry.
        </p>
      </div>

      <div className="space-y-3">
        <h3 className="text-xs font-semibold tracking-wide text-slate-300">
          NASA &amp; Open Data Attributions
        </h3>
        <dl className="divide-y divide-white/10 border-t border-b border-white/10">
          {DATA_ATTRIBUTIONS.map((item) => (
            <div key={item.title} className="py-3 space-y-1">
              <dt className="text-xs font-semibold text-white">{item.title}</dt>
              <dd className="text-xs leading-relaxed text-slate-300">
                {item.description}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
