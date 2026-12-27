import { Contrast, HelpCircle, Volume2, VolumeX, Wifi, WifiOff } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { FontScale } from '../lib/portalTypes';

export function AccessibilityBar() {
  const {
    fontScale,
    setFontScale,
    highContrast,
    setHighContrast,
    lang,
    setLang,
    isSpeaking,
    stopSpeaking,
    isOnline,
    user,
    openTour,
  } = useApp();

  const scales: Array<{ id: FontScale; label: string; aria: string }> = [
    { id: 'base', label: 'A', aria: 'Default text size' },
    { id: 'lg', label: 'A+', aria: 'Large text size' },
    { id: 'xl', label: 'A++', aria: 'Extra large text size' },
  ];

  return (
    <div
      role="region"
      aria-label={lang === 'hi' ? 'सुगम्यता विकल्प' : 'Accessibility controls'}
      className="sticky top-0 z-50 w-full bg-stone-900 text-stone-100 border-b border-stone-700"
    >
      <div className="max-w-[1440px] mx-auto px-2.5 sm:px-5 h-[44px] flex flex-nowrap items-center justify-between gap-2 overflow-hidden">
        <div className="flex items-center gap-2.5 text-xs min-w-0">
          <span className="font-semibold tracking-wide text-stone-100 whitespace-nowrap truncate">
            <span className="sm:hidden">{lang === 'hi' ? 'ग्रासियास' : 'Gracias'}</span>
            <span className="hidden sm:inline">
              {lang === 'hi' ? 'ग्रासियास लिविंग · सुगम्यता' : 'Gracias Living · Accessibility'}
            </span>
          </span>
          <span className="hidden md:inline-flex items-center gap-1.5 text-stone-300 whitespace-nowrap">
            {isOnline ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>{lang === 'hi' ? 'ऑनलाइन' : 'Online'}</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span>{lang === 'hi' ? 'ऑफ़लाइन मोड' : 'Offline Mode'}</span>
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 flex-nowrap shrink-0">
          {/* Font size switcher A / A+ / A++ */}
          <div className="inline-flex items-center border border-stone-600 rounded-lg overflow-hidden" role="group" aria-label="Text size">
            {scales.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-label={s.aria}
                aria-pressed={fontScale === s.id}
                onClick={() => setFontScale(s.id)}
                className={`px-2.5 min-h-[34px] text-xs font-semibold transition-colors cursor-pointer ${
                  fontScale === s.id ? 'bg-white text-stone-950' : 'text-stone-200 hover:bg-stone-800'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* High contrast toggle */}
          <button
            type="button"
            aria-label={lang === 'hi' ? 'हाई कॉन्ट्रास्ट मोड' : 'Toggle high contrast mode'}
            aria-pressed={highContrast}
            onClick={() => setHighContrast(!highContrast)}
            className={`inline-flex items-center gap-1.5 px-2.5 min-h-[34px] rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              highContrast
                ? 'bg-amber-300 text-stone-950 border-amber-200'
                : 'border-stone-600 text-stone-200 hover:bg-stone-800'
            }`}
          >
            <Contrast className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{lang === 'hi' ? 'कॉन्ट्रास्ट' : 'Contrast'}</span>
          </button>

          {/* Language toggle English / Hindi */}
          <button
            type="button"
            aria-label={lang === 'en' ? 'Switch language to Hindi' : 'Switch language to English'}
            onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
            className="inline-flex items-center px-2.5 min-h-[34px] rounded-lg border border-stone-600 text-xs font-semibold text-stone-100 hover:bg-stone-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            {lang === 'en' ? 'हिंदी' : 'English'}
          </button>

          {/* Stop Speech button when reading aloud */}
          {isSpeaking && (
            <button
              type="button"
              onClick={stopSpeaking}
              aria-label="Stop reading aloud"
              className="inline-flex items-center gap-1 px-2.5 min-h-[34px] rounded-lg bg-emerald-500 text-stone-950 text-xs font-semibold cursor-pointer"
            >
              <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang === 'hi' ? 'रोकें' : 'Stop'}</span>
            </button>
          )}
          {!isSpeaking && (
            <span className="sr-only">
              <Volume2 className="w-3.5 h-3.5" />
            </span>
          )}

          {/* Replay Spotlight Onboarding Tour button when signed in */}
          {user && (
            <button
              type="button"
              onClick={openTour}
              aria-label={lang === 'hi' ? 'सहायता और गाइड फिर चलाएं' : 'Help and replay guided tour'}
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 min-h-[32px] sm:min-h-[34px] rounded-lg border border-emerald-500/70 text-emerald-200 hover:bg-emerald-950 text-xs font-medium cursor-pointer whitespace-nowrap"
            >
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{lang === 'hi' ? 'मदद / टूर' : '? Tour'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
