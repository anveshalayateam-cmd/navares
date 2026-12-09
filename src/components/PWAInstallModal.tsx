import { Check, Download, ExternalLink, Globe, Share, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { downloadMainWebsite } from '../utils/downloadMainSite';

interface PWAInstallModalProps {
  open: boolean;
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isInIframe: boolean;
  onTriggerNativeInstall: () => Promise<boolean>;
  onClose: () => void;
}

export function PWAInstallModal({
  open,
  isInstallable,
  isInstalled,
  isIOS,
  isInIframe,
  onTriggerNativeInstall,
  onClose,
}: PWAInstallModalProps) {
  const [downloadedFile, setDownloadedFile] = useState(false);

  if (!open) return null;

  const handleInstallClick = async () => {
    const accepted = await onTriggerNativeInstall();
    if (accepted) {
      onClose();
    }
  };

  const handleDownloadShortcut = async () => {
    await downloadMainWebsite();
    setDownloadedFile(true);
    window.setTimeout(() => setDownloadedFile(false), 3000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-title"
      onClick={onClose}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-white/20 bg-[#0B0F17]/60 text-slate-100 backdrop-blur-xl shadow-[0_24px_64px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.14)] overflow-hidden"
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="h-14 w-14 shrink-0 rounded-2xl border border-cyan-300/35 bg-[#060a13]/75 backdrop-blur-md p-1.5 flex items-center justify-center shadow-[0_0_24px_rgba(34,211,238,0.28)]">
              <img
                src="/assets/aistudio/1123-Photoroom_ef752b24.png"
                alt="ILoveMars App Logo"
                className="h-full w-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <h2
                id="pwa-install-title"
                className="font-display text-base font-bold tracking-tight text-white truncate"
              >
                ILoveMars 3D Explorer
              </h2>
              <p className="mt-0.5 text-xs text-cyan-200/85">
                Standalone App · Live 3D Globe &amp; Online NASA Data
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close install dialog"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4 text-xs sm:text-[13px] leading-relaxed text-slate-300">
          <div className="flex items-start gap-2.5 rounded-xl border border-cyan-400/20 bg-cyan-500/[0.06] px-3.5 py-2.5 text-cyan-100/90">
            <Globe className="h-4 w-4 shrink-0 text-cyan-300 mt-0.5" aria-hidden="true" />
            <span>
              Installs with the <strong className="text-white">ILoveMars</strong> app icon and
              launches straight into the 3D Mars globe with live NASA, JPL, and Caltech data
              streaming.
            </span>
          </div>

          {isInstalled ? (
            <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-emerald-200 flex items-center gap-2.5">
              <Check className="h-4 w-4 shrink-0 text-emerald-300" />
              <span>ILoveMars is already running in standalone app mode.</span>
            </div>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={handleInstallClick}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-cyan-500 to-orange-500 px-5 py-3 text-sm font-semibold text-white shadow-[0_0_26px_rgba(34,211,238,0.35)] hover:brightness-110 transition-all cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>Install ILoveMars App</span>
            </button>
          ) : isIOS ? (
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-white">
                <Smartphone className="h-4 w-4 text-cyan-300" />
                <span>Install on iPhone / iPad</span>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-slate-300">
                <li>
                  Tap the <Share className="inline h-3.5 w-3.5 mx-0.5 text-cyan-300" />{' '}
                  <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                </li>
              </ol>
            </div>
          ) : isInIframe ? (
            <div className="space-y-3">
              <p className="text-slate-300">
                To install <strong className="text-white">ILoveMars</strong> as a desktop or
                home-screen app with its logo, open it in a full browser window first:
              </p>
              <a
                href="/?install=1"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-cyan-500 to-orange-500 px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_24px_rgba(34,211,238,0.35)] hover:brightness-110 transition-all"
              >
                <ExternalLink className="h-4 w-4" />
                <span>Open App Window to Install</span>
              </a>
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4 space-y-1.5">
              <p className="font-semibold text-white">Install via your browser</p>
              <p className="text-slate-300">
                Click the <strong className="text-white">Install app</strong> icon in your
                browser&apos;s address bar (or browser menu &rarr;{' '}
                <strong className="text-white">Install ILoveMars</strong>) to add it with the app
                logo to your desktop or home screen.
              </p>
            </div>
          )}

          {!isInstalled && (
            <div className="border-t border-white/10 pt-3 flex items-center justify-between gap-3">
              <span className="text-[11px] text-slate-400">
                Or save a direct desktop app launcher:
              </span>
              <button
                type="button"
                onClick={handleDownloadShortcut}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/12 hover:text-white transition-colors cursor-pointer shrink-0"
              >
                {downloadedFile ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-300" />
                    <span className="text-emerald-200">Saved</span>
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5 text-cyan-300" />
                    <span>App Launcher (.html)</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
