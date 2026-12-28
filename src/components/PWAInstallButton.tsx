import React, { useState } from 'react';
import { Download, Share, PlusSquare, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ className = '' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Hide completely when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  // Android / Chromium one-tap install flow
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          install().catch(() => {});
        }}
        className={`flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-lg bg-[#1A1A1A] hover:bg-[#242424] border border-[#D4AF37]/40 text-[#D4AF37] text-xs font-semibold transition-colors ${className}`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>Install Shiv Studio App</span>
      </button>
    );
  }

  // iOS Safari guided Add to Home Screen flow
  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-lg bg-[#1A1A1A] hover:bg-[#242424] border border-[#D4AF37]/40 text-[#D4AF37] text-xs font-semibold transition-colors ${className}`}
        >
          <Download className="h-4 w-4 shrink-0" />
          <span>Install App on iPhone</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#1A1A1A] border border-[#D4AF37]/30 p-5 text-white shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h3 className="text-sm font-bold text-[#D4AF37] uppercase tracking-wider">
                  Add to Home Screen
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/5"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="space-y-3 text-xs text-neutral-300">
                <li className="flex items-start gap-2.5">
                  <Share className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
                  <span>
                    Tap the <strong className="text-white">Share</strong> button in your Safari toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <PlusSquare className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
                  <span>
                    Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#E5C158] text-[#111111] text-xs font-bold uppercase tracking-wider transition-colors"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
