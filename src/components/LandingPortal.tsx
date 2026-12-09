import { useState } from 'react';
import { Check } from 'lucide-react';
import heroBackdropUrl from '../assets/images/hero_mars_horizon_1796737757415.jpg';
import { AboutSectionsContent, DataSourcesSectionsContent } from '../data/siteMetadata';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { PWAInstallModal } from './PWAInstallModal';

type PortalTab = 'home' | 'about' | 'data';

interface LandingPortalProps {
  onLaunch: () => void;
}

export function LandingPortal({ onLaunch }: LandingPortalProps) {
  const [activeTab, setActiveTab] = useState<PortalTab>('home');
  const [backdropLoaded, setBackdropLoaded] = useState<boolean>(true);
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [installModalOpen, setInstallModalOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return new URLSearchParams(window.location.search).get('install') === '1';
    } catch {
      return false;
    }
  });

  const handleDownloadAppClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setInstallModalOpen(true);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-black text-slate-100 flex flex-col">
      {/* Full-viewport cosmic Mars horizon backdrop */}
      {backdropLoaded ? (
        <img
          src={heroBackdropUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setBackdropLoaded(false)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-bottom select-none"
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black via-[#0a1017] to-[#24160e]"
        />
      )}

      {/* Atmospheric contrast scrim so centered typography stays ultra-legible while keeping Mars horizon bright */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/55 via-black/10 to-black/20"
      />
      {activeTab !== 'home' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity duration-300"
        />
      )}

      {/* Centered Top Navigation Bar with Top-Left Brand Mark */}
      <header className="relative z-20 shrink-0 pt-6 sm:pt-8 px-4 sm:px-7 flex items-center justify-center">
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          aria-label="ILoveMars Home"
          className="hidden md:inline-flex items-center gap-2.5 absolute left-7 top-6 sm:top-8 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 rounded-full pr-2"
        >
          <img
            src="/assets/aistudio/1123-Photoroom_ef752b24.png"
            alt="ILoveMars Logo"
            className="h-8 w-8 rounded-full object-contain drop-shadow-[0_0_14px_rgba(251,113,60,0.4)] group-hover:scale-105 transition-transform"
          />
          <span className="font-display text-sm font-bold tracking-wide text-white/90 group-hover:text-white">
            ILoveMars
          </span>
        </button>

        <nav
          aria-label="Landing Navigation"
          className="flex flex-wrap items-center justify-center gap-5 sm:gap-9"
        >
          {(
            [
              { id: 'home', label: 'Home' },
              { id: 'about', label: 'About' },
              { id: 'data', label: 'Data' },
            ] as const
          ).map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative pb-2.5 px-1.5 text-sm sm:text-[15px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 rounded ${
                  isActive ? 'text-white' : 'text-slate-300/75 hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute left-1/2 -bottom-0.5 -translate-x-1/2 h-[2.5px] w-14 rounded-full bg-white shadow-[0_0_12px_rgba(255,255,255,0.95)]"
                  />
                )}
              </button>
            );
          })}

          {!isInstalled && (
            <button
              type="button"
              onClick={handleDownloadAppClick}
              title="Install ILoveMars as a standalone 3D explorer app with live NASA data"
              className="inline-flex items-center gap-2 rounded-full pl-2.5 pr-4 py-1.5 text-sm sm:text-[15px] font-medium whitespace-nowrap shrink-0 cursor-pointer border border-cyan-300/60 bg-cyan-950/40 text-cyan-200 backdrop-blur-md shadow-[0_0_22px_rgba(34,211,238,0.35),inset_0_1px_0_rgba(255,255,255,0.2)] hover:bg-cyan-900/50 hover:border-cyan-200/85 hover:text-white hover:shadow-[0_0_28px_rgba(34,211,238,0.5)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/80"
            >
              <img
                src="/assets/aistudio/1123-Photoroom_ef752b24.png"
                alt=""
                aria-hidden="true"
                className="h-5 w-5 rounded-full object-contain"
              />
              <span>Download</span>
            </button>
          )}
          {isInstalled && (
            <span className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-emerald-200 border border-emerald-400/35 bg-emerald-950/35 backdrop-blur-md">
              <Check className="h-3.5 w-3.5 text-emerald-300" />
              <span>App Installed</span>
            </span>
          )}
        </nav>
      </header>

      {/* Active Tab Content */}
      <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center px-4 sm:px-6 pb-8 pt-4">
        {activeTab === 'home' && (
          <section className="max-w-3xl mx-auto text-center -mt-8 sm:-mt-12">
            <h1 className="font-display font-bold uppercase tracking-[0.03em] text-white text-4xl sm:text-5xl md:text-6xl leading-[1.06] drop-shadow-[0_6px_28px_rgba(0,0,0,0.9)]">
              UNCOVER THE RED
              <br />
              PLANET IN 3D
            </h1>
            <p className="mt-5 max-w-2xl mx-auto text-sm sm:text-[15px] md:text-base leading-relaxed text-slate-200/85 font-normal drop-shadow-[0_2px_12px_rgba(0,0,0,0.9)]">
              Experience Mars like never before with high-resolution MOLA/CTX topography,
              real-time atmospheric rendering, and comprehensive planetary data layers.
              Explore ancient river valleys and colossal volcanoes from your browser.
            </p>
            <div className="mt-9 flex justify-center">
              <button
                type="button"
                onClick={onLaunch}
                className="group relative inline-flex rounded-full p-[1.5px] bg-gradient-to-r from-cyan-400 via-sky-200/75 to-orange-400 shadow-[-10px_0_28px_rgba(34,211,238,0.45),10px_0_28px_rgba(251,146,60,0.45)] hover:shadow-[-14px_0_36px_rgba(34,211,238,0.65),14px_0_36px_rgba(251,146,60,0.65)] active:scale-[0.985] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
              >
                <span className="inline-flex items-center justify-center rounded-full bg-[#161e26]/55 backdrop-blur-xl px-12 py-3.5 text-base sm:text-[17px] font-semibold tracking-wide text-white group-hover:bg-[#1e2934]/65 transition-colors">
                  Launch
                </span>
              </button>
            </div>
          </section>
        )}

        {activeTab === 'about' && (
          <section
            aria-label="About ILoveMars"
            className="w-full max-w-3xl max-h-[calc(100vh-140px)] flex flex-col rounded-2xl border border-white/20 bg-[#090d14]/48 backdrop-blur-xl shadow-[0_24px_80px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.12)] overflow-hidden"
          >
            <div className="flex items-center justify-between gap-4 border-b border-white/10 px-6 py-4 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/assets/aistudio/1123-Photoroom_ef752b24.png"
                  alt=""
                  aria-hidden="true"
                  className="h-7 w-7 shrink-0 rounded-full object-contain"
                />
                <h2 className="font-display text-lg font-bold tracking-tight text-white truncate">
                  About ILoveMars
                </h2>
              </div>
              <button
                type="button"
                onClick={onLaunch}
                className="inline-flex rounded-full p-[1px] bg-gradient-to-r from-cyan-400 to-orange-400 hover:brightness-110 transition-all cursor-pointer shrink-0"
              >
                <span className="rounded-full bg-[#151d25]/60 backdrop-blur-md px-4 py-1.5 text-xs font-semibold text-white">
                  Launch 3D Explorer
                </span>
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 select-text">
              <AboutSectionsContent />
            </div>
          </section>
        )}

        {activeTab === 'data' && (
          <section
            aria-label="Data Sources & Attributions"
            className="w-full max-w-4xl max-h-[calc(100vh-140px)] flex flex-col rounded-2xl border border-white/20 bg-[#090d14]/48 backdrop-blur-xl shadow-[0_24px_80px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.12)] overflow-hidden"
          >
            <div className="flex items-center justify-between gap-4 border-b border-white/10 px-6 py-4 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src="/assets/aistudio/1123-Photoroom_ef752b24.png"
                  alt=""
                  aria-hidden="true"
                  className="h-7 w-7 shrink-0 rounded-full object-contain"
                />
                <h2 className="font-display text-lg font-bold tracking-tight text-white truncate">
                  Data Sources &amp; Attributions
                </h2>
              </div>
              <button
                type="button"
                onClick={onLaunch}
                className="inline-flex rounded-full p-[1px] bg-gradient-to-r from-cyan-400 to-orange-400 hover:brightness-110 transition-all cursor-pointer shrink-0"
              >
                <span className="rounded-full bg-[#151d25]/60 backdrop-blur-md px-4 py-1.5 text-xs font-semibold text-white">
                  Launch 3D Explorer
                </span>
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 select-text">
              <DataSourcesSectionsContent />
            </div>
          </section>
        )}
      </div>

      <PWAInstallModal
        open={installModalOpen}
        isInstallable={isInstallable}
        isInstalled={isInstalled}
        isIOS={isIOS}
        isInIframe={isInIframe}
        onTriggerNativeInstall={install}
        onClose={() => setInstallModalOpen(false)}
      />
    </div>
  );
}
