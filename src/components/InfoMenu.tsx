import { Database, Info, MoreVertical, Radio, RotateCw, ShieldCheck, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AboutSectionsContent, DataSourcesSectionsContent } from '../data/siteMetadata';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { MarsClockWidget } from './MarsClockWidget';
import { PWAInstallModal } from './PWAInstallModal';

export type InfoModalType = 'rescue' | 'details' | 'about' | null;

interface InfoMenuProps {
  hasTargetCardOpen: boolean;
}


const COMPASS_DIRS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];

function bearingToCardinal(deg: number): string {
  const idx = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return COMPASS_DIRS[idx];
}

// Base beacon sits at 042 deg relative to default 0 deg astronaut orientation
const BEACON_BASE_AZIMUTH_DEG = 42;

export function InfoMenu({ hasTargetCardOpen }: InfoMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<InfoModalType>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [astronautFacingDeg, setAstronautFacingDeg] = useState<number>(0);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();

  // Capture-phase global pointerdown closes dropdown even when clicking on Cesium canvas
  useEffect(() => {
    const handlePointerDownCapture = (e: PointerEvent) => {
      if (!menuOpen) return;
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDownCapture, { capture: true });
    return () => {
      document.removeEventListener('pointerdown', handlePointerDownCapture, { capture: true });
    };
  }, [menuOpen]);

  // Escape closes active modal or dropdown before global shortcuts fire
  useEffect(() => {
    if (!menuOpen && !activeModal) return;

    const handleKeyDownCapture = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (activeModal) {
          setActiveModal(null);
        } else if (menuOpen) {
          setMenuOpen(false);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDownCapture, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDownCapture, { capture: true });
    };
  }, [menuOpen, activeModal]);

  const openModal = (modal: Exclude<InfoModalType, null>) => {
    setMenuOpen(false);
    setActiveModal(modal);
  };

  // Interactive Detachable Spacesuit RDF Remote telemetry
  const relativeBearingDeg =
    ((BEACON_BASE_AZIMUTH_DEG - astronautFacingDeg) % 360 + 360) % 360;
  const paddedBearing = String(Math.round(relativeBearingDeg) % 360).padStart(3, '0');
  const cardinalDir = bearingToCardinal(relativeBearingDeg);
  const thetaRad = (relativeBearingDeg * Math.PI) / 180;
  const directionalGain = 0.5 + 0.5 * Math.cos(thetaRad);
  const intensityPct = Math.round(22 + 75 * Math.pow(directionalGain, 0.9));
  const signalDbm = Math.round(-89 + (intensityPct / 100) * 40);
  const isStrongLock = relativeBearingDeg <= 30 || relativeBearingDeg >= 330;
  const signalStatus =
    intensityPct >= 82 ? 'STRONG LOCK' : intensityPct >= 52 ? 'NOMINAL RDF' : 'SUIT SHADOW';

  return (
    <>
      {/* Top-Right 3-Dot Menu Container */}
      <div
        ref={menuContainerRef}
        className={`fixed top-3 right-2.5 sm:top-4 sm:right-4 z-40 flex items-center transition-all duration-200 ease-out ${
          hasTargetCardOpen
            ? 'md:-translate-x-[367px] max-md:pointer-events-none max-md:opacity-0 max-md:scale-95 pointer-events-auto'
            : 'translate-x-0 opacity-100 scale-100 pointer-events-auto'
        }`}
      >
        <MarsClockWidget />
        {/* Circular 3-Dot Menu Trigger */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Open menu for astronaut rescue, details, and about"
            title="Menu"
            className={`flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.12)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400/75 ${
              menuOpen
                ? 'border-orange-400/55 bg-[#0B0F17]/60 text-white'
                : 'border-white/20 bg-[#0B0F17]/50 text-slate-200 hover:bg-white/12 hover:text-white'
            }`}
          >
            <MoreVertical className="h-4 w-4" aria-hidden="true" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Atlas information menu"
              className="hud-scroll absolute right-0 mt-2 max-h-[calc(100dvh-5rem)] w-48 max-w-[calc(100vw-1.5rem)] origin-top-right overflow-y-auto rounded-2xl border border-white/20 bg-[#0B0F17]/58 p-1.5 backdrop-blur-xl shadow-[0_20px_50px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.14)]"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => openModal('rescue')}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/15 hover:text-white cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/75"
              >
                <Radio className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                <span>Astronaut Rescue</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => openModal('details')}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400/75"
              >
                <Database className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden="true" />
                <span>Details</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => openModal('about')}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400/75"
              >
                <Info className="h-4 w-4 shrink-0 text-orange-400" aria-hidden="true" />
                <span>About</span>
              </button>

              {!isInstalled && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={async () => {
                    setMenuOpen(false);
                    if (isInstallable) {
                      const accepted = await install();
                      if (accepted) return;
                    }
                    setInstallModalOpen(true);
                  }}
                  className="mt-1 flex w-full items-center gap-2.5 rounded-xl border-t border-white/10 px-3 py-2.5 text-left text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-500/15 hover:text-white cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/75"
                >
                  <img
                    src="/assets/aistudio/1123-Photoroom_ef752b24.png"
                    alt=""
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 rounded-full object-contain"
                  />
                  <span>Install App</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Centered Glassmorphism Modal Dialogs */}
      {activeModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="info-modal-title"
          onClick={() => setActiveModal(null)}
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-2.5 sm:p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative flex max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] w-full flex-col overflow-hidden rounded-2xl border border-white/20 bg-[#0B0F17]/60 text-slate-100 backdrop-blur-xl shadow-[0_24px_64px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.14)] ${
              activeModal === 'rescue' ? 'max-w-2xl' : 'max-w-xl'
            }`}
          >
            {/* Modal Header */}
            <div className="flex shrink-0 items-center justify-between gap-3 sm:gap-4 border-b border-white/10 px-4 py-3 sm:px-5 sm:py-4">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/assets/aistudio/1123-Photoroom_ef752b24.png"
                  alt=""
                  aria-hidden="true"
                  className="h-8 w-8 shrink-0 rounded-full object-contain"
                />
                <div className="min-w-0">
                  <p className="truncate text-[10px] sm:text-[11px] font-medium tracking-wide text-amber-300/90">
                    {activeModal === 'rescue'
                      ? 'Original Non-GPS EVA Survival Hardware Concept'
                      : activeModal === 'details'
                        ? 'Scientific Calibration & Imagery Provenance'
                        : 'NASA International Space Apps Challenge'}
                  </p>
                  <h2
                    id="info-modal-title"
                    className="mt-0.5 font-display text-sm sm:text-lg font-bold tracking-tight text-white"
                  >
                    {activeModal === 'rescue'
                      ? 'Martian Surface Rescue Protocol: Radio Direction-Finding (RDF) Homing System'
                      : activeModal === 'details'
                        ? 'Details & Data Sources'
                        : 'About'}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label="Close modal"
                className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-white/10 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-400/75"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="hud-scroll min-h-0 flex-1 overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4 space-y-4">
              {activeModal === 'rescue' ? (
                <>
                  {/* Interactive Detachable Spacesuit RDF Remote Mockup & Simulator */}
                  <div className="rounded-2xl border border-emerald-400/30 bg-[#060B0E]/55 p-3 sm:p-4 space-y-3 sm:space-y-4 backdrop-blur-md">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                        <span className="text-xs font-semibold text-white">
                          Interactive Preview: Detachable Spacesuit RDF Remote
                        </span>
                      </div>
                      <span className="font-mono-tabular text-[11px] text-emerald-300/90">
                        400 MHz VHF/UHF · Dual-Antenna
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-[248px_1fr] gap-4 items-center">
                      {/* Ruggedized EVA Handheld/Wrist Remote Hardware SVG + Live Digital Screen */}
                      <div className="mx-auto w-full max-w-[240px] select-none">
                        {/* Dual Top RDF Whip Antennas */}
                        <div className="flex justify-between px-9">
                          <div className="flex flex-col items-center">
                            <div className="h-1.5 w-1.5 rounded-full bg-amber-400 shadow-[0_0_8px_#FBBF24]" />
                            <div className="h-6 w-1 rounded-t bg-gradient-to-b from-slate-300 to-slate-600" />
                            <span className="font-mono-tabular text-[8px] text-slate-400 -mt-0.5">
                              ANT-A
                            </span>
                          </div>
                          <div className="flex flex-col items-center">
                            <div className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34D399]" />
                            <div className="h-6 w-1 rounded-t bg-gradient-to-b from-slate-300 to-slate-600" />
                            <span className="font-mono-tabular text-[8px] text-slate-400 -mt-0.5">
                              ANT-B
                            </span>
                          </div>
                        </div>

                        {/* Ruggedized Titanium Chassis */}
                        <div className="relative rounded-2xl border-2 border-slate-500/70 bg-gradient-to-b from-slate-800/80 via-slate-900/80 to-slate-950/85 p-3 shadow-[0_12px_30px_rgba(0,0,0,0.65)] backdrop-blur-md">
                          {/* Quick-Detach Wrist/Chest Rail Latches */}
                          <div className="mb-2 flex items-center justify-between text-[9px] font-mono-tabular text-slate-400">
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 border border-slate-700">
                              EVA-RDF-01
                            </span>
                            <span
                              className={`font-semibold ${
                                isStrongLock ? 'text-emerald-300' : 'text-amber-300'
                              }`}
                            >
                              {signalStatus}
                            </span>
                          </div>

                          {/* Glowing Digital OLED Screen */}
                          <div className="relative overflow-hidden rounded-xl border border-emerald-400/40 bg-[#030A07]/75 p-3 shadow-[inset_0_0_24px_rgba(16,185,129,0.16)] backdrop-blur-sm">
                            {/* Subtle Tactical Reticle Ring + Live Rotating Homing Arrow */}
                            <div className="mx-auto flex h-28 w-28 items-center justify-center">
                              <svg
                                viewBox="0 0 112 112"
                                className="h-28 w-28"
                                role="img"
                                aria-label={`RDF homing arrow pointing ${paddedBearing} degrees ${cardinalDir}`}
                              >
                                <circle
                                  cx="56"
                                  cy="56"
                                  r="50"
                                  fill="rgba(16, 185, 129, 0.05)"
                                  stroke="rgba(52, 211, 153, 0.25)"
                                  strokeWidth="1.2"
                                />
                                <circle
                                  cx="56"
                                  cy="56"
                                  r="36"
                                  fill="none"
                                  stroke="rgba(52, 211, 153, 0.16)"
                                  strokeDasharray="3 3"
                                  strokeWidth="1"
                                />
                                <line
                                  x1="56"
                                  y1="8"
                                  x2="56"
                                  y2="14"
                                  stroke="#34D399"
                                  strokeWidth="1.5"
                                />
                                <text
                                  x="56"
                                  y="23"
                                  textAnchor="middle"
                                  fill="#6EE7B7"
                                  fontSize="7"
                                  fontWeight="700"
                                >
                                  FWD
                                </text>
                                <text
                                  x="97"
                                  y="58.5"
                                  textAnchor="middle"
                                  fill="#475569"
                                  fontSize="6.5"
                                >
                                  90
                                </text>
                                <text
                                  x="56"
                                  y="100"
                                  textAnchor="middle"
                                  fill="#475569"
                                  fontSize="6.5"
                                >
                                  180
                                </text>
                                <text
                                  x="15"
                                  y="58.5"
                                  textAnchor="middle"
                                  fill="#475569"
                                  fontSize="6.5"
                                >
                                  270
                                </text>

                                {/* Rotating Directional Homing Arrow */}
                                <g
                                  style={{
                                    transform: `rotate(${relativeBearingDeg}deg)`,
                                    transformOrigin: '56px 56px',
                                    transition: 'transform 120ms ease-out',
                                  }}
                                >
                                  <polygon
                                    points="56,16 66,52 56,45 46,52"
                                    fill={isStrongLock ? '#00FF41' : '#FBBF24'}
                                  />
                                  <line
                                    x1="56"
                                    y1="45"
                                    x2="56"
                                    y2="82"
                                    stroke={isStrongLock ? '#00FF41' : '#FBBF24'}
                                    strokeWidth="3"
                                    strokeLinecap="round"
                                  />
                                  <circle cx="56" cy="56" r="4" fill="#F8FAFC" />
                                </g>
                              </svg>
                            </div>

                            {/* High-Contrast Digital Bearing & Radio Wave Intensity Readouts */}
                            <div className="mt-1.5 border-t border-emerald-400/20 pt-2 text-center space-y-1">
                              <div className="font-mono-tabular text-sm font-bold tracking-wide text-emerald-300">
                                BEARING: {paddedBearing}° {cardinalDir}
                              </div>
                              <div className="font-mono-tabular text-[11px] font-semibold text-amber-300">
                                SIGNAL: {signalDbm} dBm | {intensityPct}% INTENSITY
                              </div>
                              {/* Segmented RF Signal Bar */}
                              <div className="grid grid-cols-10 gap-0.5 pt-1" aria-hidden="true">
                                {Array.from({ length: 10 }).map((_, idx) => {
                                  const active = intensityPct >= (idx + 1) * 9.5;
                                  return (
                                    <span
                                      key={idx}
                                      className={`h-1.5 rounded-[2px] transition-colors ${
                                        active
                                          ? idx >= 7
                                            ? 'bg-[#00FF41]'
                                            : idx >= 4
                                              ? 'bg-emerald-400'
                                              : 'bg-amber-400'
                                          : 'bg-white/10'
                                      }`}
                                    />
                                  );
                                })}
                              </div>
                            </div>
                          </div>

                          {/* Hardware Tactile Latch & Mode Buttons */}
                          <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center font-mono-tabular text-[9px] text-slate-300">
                            <span className="rounded-md border border-white/10 bg-white/[0.04] py-1">
                              DETACH
                            </span>
                            <span className="rounded-md border border-emerald-400/30 bg-emerald-500/15 py-1 text-emerald-300">
                              RDF CH-1
                            </span>
                            <span className="rounded-md border border-white/10 bg-white/[0.04] py-1">
                              RELAY
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Interactive "Test / Rotate Astronaut" Controls & Live Explanation */}
                      <div className="space-y-3">
                        <div>
                          <div className="flex items-center justify-between text-xs mb-1.5">
                            <label
                              htmlFor="astronaut-rotate-slider"
                              className="font-semibold text-white"
                            >
                              Test / Rotate Astronaut Facing
                            </label>
                            <span className="font-mono-tabular text-amber-300 font-semibold">
                              {astronautFacingDeg}° Heading
                            </span>
                          </div>
                          <input
                            id="astronaut-rotate-slider"
                            type="range"
                            min={0}
                            max={359}
                            value={astronautFacingDeg}
                            onChange={(e) => setAstronautFacingDeg(Number(e.target.value))}
                            className="w-full accent-amber-400 cursor-pointer"
                          />
                          <div className="mt-1 flex justify-between font-mono-tabular text-[10px] text-slate-400">
                            <span>0°</span>
                            <span>90°</span>
                            <span>180°</span>
                            <span>270°</span>
                            <span>359°</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setAstronautFacingDeg((prev) => (prev + 45) % 360)
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/25 hover:text-white cursor-pointer whitespace-nowrap"
                          >
                            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Rotate Astronaut +45°</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setAstronautFacingDeg(0)}
                            className="rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/15 hover:text-white cursor-pointer whitespace-nowrap"
                          >
                            Reset (042° NE)
                          </button>
                        </div>

                        <p className="text-[11px] leading-relaxed text-slate-300">
                          Rotating the astronaut dynamically shifts the relative bearing arrow and
                          dual-antenna reception intensity. When facing the base beacon (within
                          ±30°), radio wave intensity peaks near{' '}
                          <span className="font-mono-tabular text-emerald-300">-50 dBm</span>; facing
                          away introduces EVA suit shadowing and drops intensity.
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* The Martian Navigation Problem */}
                  <div className="space-y-1.5">
                    <h3 className="text-xs font-semibold tracking-wide text-orange-300">
                      The Martian Navigation Problem
                    </h3>
                    <p className="text-xs sm:text-[13px] leading-relaxed text-slate-200">
                      Mars has <strong className="text-white">no GPS constellation</strong> and{' '}
                      <strong className="text-white">no global magnetic field</strong> for standard
                      compasses. Astronauts caught in blinding global dust storms or rugged canyons
                      can quickly lose visual contact with their lander and become disoriented.
                    </p>
                  </div>

                  {/* The Proposed Solution */}
                  <div className="border-t border-white/10 pt-3.5 space-y-2.5">
                    <h3 className="text-xs font-semibold tracking-wide text-emerald-300">
                      The Proposed Solution (Landing Beacon + Detachable Spacesuit Remote)
                    </h3>
                    <ol className="space-y-2 text-xs sm:text-[13px] leading-relaxed text-slate-200">
                      <li>
                        <strong className="text-white">
                          1. Landing Site Radio Transceiver Beacon:
                        </strong>{' '}
                        Upon touchdown on Mars, astronauts deploy a compact, high-efficiency VHF/UHF
                        radio beacon at the lander/habitat base that continuously broadcasts an
                        omnidirectional homing pulse capable of penetrating dust storms and
                        diffracting around crater rims.
                      </li>
                      <li>
                        <strong className="text-white">2. Detachable Spacesuit RDF Remote:</strong>{' '}
                        Every astronaut spacesuit is equipped with a rugged,{' '}
                        <strong className="text-white">detachable wrist/chest remote receiver</strong>{' '}
                        utilizing dual-antenna{' '}
                        <strong className="text-white">Radio Direction-Finding (RDF)</strong>. If an
                        astronaut becomes separated or disoriented, they detach the remote to
                        navigate back safely without relying on satellites or magnetic compasses.
                      </li>
                      <li>
                        <strong className="text-white">
                          3. Rover &amp; Orbiter Relay Integration:
                        </strong>{' '}
                        If steep canyon terrain blocks direct line-of-sight to the lander, nearby
                        surface rovers (prioritized first) and overhead orbiters act as emergency
                        radio signal repeaters.
                      </li>
                    </ol>
                  </div>
                </>
              ) : activeModal === 'details' ? (
                <DataSourcesSectionsContent />
              ) : (
                <AboutSectionsContent />
              )}
            </div>
          </div>
        </div>
      )}
      <PWAInstallModal
        open={installModalOpen}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isIOS={isIOS}
        isInIframe={isInIframe}
        onTriggerNativeInstall={install}
        onClose={() => setInstallModalOpen(false)}
      />
    </>
  );
}
