import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import type { PortalRole, TourStep } from '../lib/portalTypes';

export const TOUR_STEPS_BY_ROLE: Record<PortalRole, TourStep[]> = {
  founder: [
    {
      selector: '[data-tour="founder-search"]',
      titleEn: 'Global Hybrid Memory Search (Cmd+K)',
      titleHi: 'ग्लोबल हाइब्रिड मेमोरी सर्च (Cmd+K)',
      whatEn: 'Searches resident life stories, shift notes, medications, SOPs, and incidents together using vector + keyword RRF ranking.',
      whatHi: 'वेक्टर और कीवर्ड रैंकिंग से रेजिडेंट की आदतें, शिफ्ट नोट्स, दवाएं और SOP एक साथ खोजें।',
      whenEn: 'Use before clinical reviews, family calls, or when checking evening agitation patterns across homes.',
      whenHi: 'क्लीनिकल समीक्षा या परिवार के साथ कॉल से पहले उपयोग करें।',
      exampleEn: 'Try typing: "residents who get agitated after 5 PM" or "sugar spikes last week".',
      exampleHi: 'खोजें: "residents who get agitated after 5 PM"।',
    },
    {
      selector: '[data-tour="founder-groq"]',
      titleEn: 'Clinical Disease Pattern Analyzer',
      titleHi: 'क्लीनिकल पैटर्न विश्लेषक',
      whatEn: 'Uses Groq decision-support modeling to scan 14-day vitals trends for drift, anomaly clusters, and review priorities.',
      whatHi: '14 दिनों के वाइटल्स पैटर्न को स्कैन करके संभावित जोखिमों की प्राथमिकता दिखाता है।',
      whenEn: 'Run during morning rounds before speaking with treating physicians. Never diagnoses or prescribes.',
      whenHi: 'डॉक्टर से चर्चा से पहले सुबह के राउंड में उपयोग करें। यह केवल निर्णय-सहायता है।',
      exampleEn: 'Select Harbhajan Singh Bhatia (Rm 203) to inspect SpO₂ and sugar drift notes.',
      exampleHi: 'हरभजन सिंह भाटिया (कमरा 203) चुनकर विश्लेषण चलाएं।',
    },
    {
      selector: '[data-tour="founder-automations"]',
      titleEn: 'Safety-Gated Automations & Logs',
      titleHi: 'स्वचालित सूचनाएं और सेफ्टी गेट',
      whatEn: 'Dispatches Daily Family Digests (holding abnormal vitals), Low Petty Cash (<₹5,000) alerts, and 4-hour Equipment SLA fan-outs.',
      whatHi: 'परिवार को दैनिक अपडेट, कम पेटी कैश (<₹5,000) और 4-घंटे के उपकरण SLA अलर्ट भेजता है।',
      whenEn: 'Trigger test runs here or audit delivery status and HTML email previews every evening.',
      whenHi: 'हर शाम ईमेल प्रीव्यू और डिलीवरी लॉग की जांच के लिए उपयोग करें।',
      exampleEn: 'Click "Send Daily Digests" to inspect the abnormal-vital hold notice.',
      exampleHi: '"Send Daily Digests" दबाएं और सुरक्षा होल्ड देखें।',
    },
    {
      selector: '[data-tour="founder-security"]',
      titleEn: 'Security, Sessions & Audit Center',
      titleHi: 'सुरक्षा, सेशन और ऑडिट सेंटर',
      whatEn: 'Monitors active devices, freezes compromised accounts, revokes sessions instantly, and exports 1-year immutable CSV audit logs.',
      whatHi: 'सक्रिय डिवाइस देखें, संदिग्ध खाते फ्रीज करें और 1 साल का ऑडिट लॉग CSV डाउनलोड करें।',
      whenEn: 'Review weekly for DPDP compliance or immediately if a floor tablet is misplaced.',
      whenHi: 'साप्ताहिक ऑडिट या टैबलेट खोने पर तुरंत उपयोग करें।',
      exampleEn: 'Click "Export Audit CSV" to download a signed compliance snapshot.',
      exampleHi: 'ऑडिट रिपोर्ट के लिए "Export Audit CSV" दबाएं।',
    },
  ],
  nurse: [
    {
      selector: '[data-tour="nurse-search"]',
      titleEn: 'Instant Care Memory Search',
      titleHi: 'तुरंत केयर मेमोरी खोज',
      whatEn: 'Finds resident calming routines, dementia triggers, favorite tea times, and medication schedules for your assigned home.',
      whatHi: 'अपने होम के रेजिडेंट्स की चाय का समय, शांत करने वाला संगीत और दवाएं तुरंत खोजें।',
      whenEn: 'Use whenever a resident becomes restless or before covering a colleague’s floor.',
      whenHi: 'जब कोई बुज़ुर्ग बेचैन हों या नई शिफ्ट में आएं तब उपयोग करें।',
      exampleEn: 'Try searching: "agitated after 5 PM" to see Mehta ji’s calming routine.',
      exampleHi: 'खोजें: "agitated after 5 PM" और मेहता जी की दिनचर्या देखें।',
    },
    {
      selector: '[data-tour="nurse-voice"]',
      titleEn: 'Hindi / English Voice Logger',
      titleHi: 'हिंदी / अंग्रेज़ी वॉइस लॉगर',
      whatEn: 'Records bedside notes in Hindi, Hinglish, or English, transcribes via Whisper, and builds a 1-tap confirmation card before saving.',
      whatHi: 'बोलकर वाइटल्स और चाय-नाश्ता दर्ज करें। सेव करने से पहले आप 1-टैप में पुष्टि करेंगे।',
      whenEn: 'Use after 7 AM tea rounds or bedside BP/SpO₂ checks to avoid manual typing.',
      whenHi: 'सुबह 7 बजे चाय और BP/SpO₂ चेक के बाद उपयोग करें।',
      exampleEn: 'Say: "Mehta ji room 101 BP 126/80 SpO2 97 morning tea taken".',
      exampleHi: 'बोलें: "मेहता जी कमरा 101 बीपी 126/80 ऑक्सीजन 97 सुबह की चाय ले ली"।',
    },
    {
      selector: '[data-tour="nurse-vitals"]',
      titleEn: 'Bedside Vitals & MAR Station',
      titleHi: 'वाइटल्स और दवा (MAR) स्टेशन',
      whatEn: 'Log readings and tick off scheduled medicines. Abnormal vitals automatically trigger a clinical safety hold.',
      whatHi: 'वाइटल्स दर्ज करें और दवाएं टिक करें। असामान्य रीडिंग अपने आप डॉक्टर के लिए होल्ड होगी।',
      whenEn: 'Check during morning, afternoon, and evening shift handovers.',
      whenHi: 'हर शिफ्ट हैंडओवर के दौरान जांचें।',
      exampleEn: 'Tap a medication row once given to timestamp administration.',
      exampleHi: 'दवा देने के बाद उस लाइन पर टैप करके समय दर्ज करें।',
    },
  ],
  family: [
    {
      selector: '[data-tour="family-readaloud"]',
      titleEn: 'Read Update Aloud',
      titleHi: 'अपडेट बोलकर सुनें',
      whatEn: 'Reads your loved one’s latest calm routine, meal updates, and daily highlights out loud in English or Hindi.',
      whatHi: 'आपके प्रियजन का आज का अपडेट अंग्रेज़ी या हिंदी में बोलकर सुनाता है।',
      whenEn: 'Handy while commuting, cooking, or sharing the daily update with relatives abroad.',
      whenHi: 'यात्रा के दौरान या विदेश में परिवार के साथ सुनने के लिए उपयोगी।',
      exampleEn: 'Switch language in the top bar to हिंदी and tap Read Aloud.',
      exampleHi: 'ऊपर से हिंदी चुनें और "सुनें" दबाएं।',
    },
    {
      selector: '[data-tour="family-assistant"]',
      titleEn: 'Ask Gracias Care Assistant',
      titleHi: 'ग्रासियास केयर सहायक से पूछें',
      whatEn: 'Answers routine questions about tea timing, visiting hours, doctor links, and care pricing using verified home context.',
      whatHi: 'चाय का समय, मिलने का समय, डॉक्टर लिंक और शुल्क के बारे में तुरंत जानकारी देता है।',
      whenEn: 'Use anytime from Delhi NCR or overseas when you want a quick reassuring check.',
      whenHi: 'जब भी तुरंत जानकारी चाहिए हो तब उपयोग करें।',
      exampleEn: 'Ask: "What tea does Mehta ji enjoy at 7 AM?"',
      exampleHi: 'पूछें: "मेहता जी को सुबह 7 बजे कौन सी चाय पसंद है?"',
    },
    {
      selector: '[data-tour="family-portal-main"]',
      titleEn: 'Timeline, Petty Cash & Doctor Links',
      titleHi: 'टाइमलाइन, पेटी कैश और डॉक्टर लिंक',
      whatEn: 'Track 7/30/90-day vitals trends, review ₹25,000 petty cash receipts, manage DPDP consents, and share 72-hour doctor links.',
      whatHi: 'वाइटल्स चार्ट, ₹25,000 पेटी कैश रसीदें, DPDP सहमति और 72-घंटे का डॉक्टर लिंक देखें।',
      whenEn: 'Use before calling your parent’s treating physician or topping up petty cash.',
      whenHi: 'डॉक्टर को रिपोर्ट भेजने या पेटी कैश जोड़ने के लिए उपयोग करें।',
      exampleEn: 'Open the Doctor Share tab to generate an expiring read-only chart link.',
      exampleHi: 'डॉक्टर शेयर टैब खोलकर सुरक्षित लिंक बनाएं।',
    },
  ],
  resident: [
    {
      selector: '[data-tour="resident-sos"]',
      titleEn: 'One-Tap Nurse Help (SOS)',
      titleHi: 'एक टैप में नर्स बुलाएं (SOS)',
      whatEn: 'Alerts our on-duty nurse desk and floor supervisor right away.',
      whatHi: 'तुरंत ऑन-ड्यूटी नर्स और फ्लोर सुपरवाइजर को संदेश भेजता है।',
      whenEn: 'Press anytime you feel dizzy, uncomfortable, or need immediate assistance.',
      whenHi: 'जब भी चक्कर आएं या तुरंत मदद चाहिए हो तो दबाएं।',
      exampleEn: 'Tap the large red button once and remain seated calmly.',
      exampleHi: 'लाल बटन एक बार दबाएं और आराम से बैठें।',
    },
    {
      selector: '[data-tour="resident-read"]',
      titleEn: 'Listen to Today’s Plan',
      titleHi: 'आज की दिनचर्या सुनें',
      whatEn: 'Speaks your 7 AM tea, meals, gentle activities, and nurse visit schedule slowly and clearly.',
      whatHi: 'सुबह 7 बजे चाय, भोजन और नर्स की विज़िट साफ आवाज़ में सुनाता है।',
      whenEn: 'Tap whenever you want to hear what comes next today.',
      whenHi: 'जब भी आज का समय जानना हो तब दबाएं।',
      exampleEn: 'Tap "Read My Day Aloud" anytime.',
      exampleHi: '"मेरा आज का दिन सुनें" दबाएं।',
    },
    {
      selector: '[data-tour="resident-family"]',
      titleEn: 'Talk to Family & Photos',
      titleHi: 'परिवार से बात और फ़ोटो',
      whatEn: 'Quick large buttons to open family updates, comforting memories, or ask a question by voice.',
      whatHi: 'बड़े बटन से परिवार के संदेश, फ़ोटो देखें या आवाज़ से प्रश्न पूछें।',
      whenEn: 'Enjoy in the morning after tea or in the peaceful evening garden hour.',
      whenHi: 'सुबह चाय के बाद या शाम को आराम के समय उपयोग करें।',
      exampleEn: 'Tap "My Family Photos" to view warm memories.',
      exampleHi: '"मेरे परिवार की फ़ोटो" दबाएं।',
    },
  ],
};

export function OnboardingTour() {
  const { user, tourOpen, completeTour, lang } = useApp();
  const [stepIdx, setStepIdx] = useState(0);
  const [rect, setRect] = useState<{ top: number; left: number; width: number; height: number } | null>(null);

  const steps = user ? TOUR_STEPS_BY_ROLE[user.role] : [];
  const current = steps[stepIdx];

  useEffect(() => {
    if (tourOpen) setStepIdx(0);
  }, [tourOpen]);

  useEffect(() => {
    if (!tourOpen || !current) {
      setRect(null);
      return;
    }

    const updateSpotlight = () => {
      const el = document.querySelector(current.selector);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => {
          const r = el.getBoundingClientRect();
          setRect({
            top: Math.max(8, r.top - 8),
            left: Math.max(8, r.left - 8),
            width: r.width + 16,
            height: r.height + 16,
          });
        }, 200);
      } else {
        setRect(null);
      }
    };

    updateSpotlight();
    window.addEventListener('resize', updateSpotlight);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') completeTour(true);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', updateSpotlight);
      window.removeEventListener('keydown', onKey);
    };
  }, [completeTour, current, tourOpen]);

  if (!tourOpen || !user || !current) return null;

  const isLast = stepIdx === steps.length - 1;
  const title = lang === 'hi' ? current.titleHi : current.titleEn;
  const what = lang === 'hi' ? current.whatHi : current.whatEn;
  const when = lang === 'hi' ? current.whenHi : current.whenEn;
  const example = lang === 'hi' ? current.exampleHi : current.exampleEn;

  const cardStyle =
    rect && rect.top + rect.height + 290 < window.innerHeight
      ? { top: `${rect.top + rect.height + 16}px`, left: `${Math.min(Math.max(16, rect.left), window.innerWidth - 380)}px` }
      : rect && rect.top > 300
        ? { top: `${Math.max(56, rect.top - 290)}px`, left: `${Math.min(Math.max(16, rect.left), window.innerWidth - 380)}px` }
        : { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' };

  return (
    <div
      className="fixed inset-0 z-[100]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Backdrop — only fill full screen when no target element rect is available */}
      {!rect ? (
        <div className="fixed inset-0 bg-stone-950/65" onClick={() => completeTour(true)} />
      ) : (
        <div className="fixed inset-0" onClick={() => completeTour(true)} />
      )}

      {/* Spotlight Ring with clean cutout hole */}
      {rect && (
        <div
          className="fixed rounded-2xl border-2 border-emerald-400 pointer-events-none transition-all duration-300"
          style={{
            top: `${rect.top}px`,
            left: `${rect.left}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            boxShadow: '0 0 0 9999px rgba(12, 10, 9, 0.58)',
          }}
        />
      )}

      {/* Callout Card */}
      <div
        className="fixed w-[calc(100vw-32px)] max-w-[368px] bg-white text-stone-900 rounded-2xl shadow-2xl border border-stone-200 p-5 space-y-3 z-[101]"
        style={cardStyle}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-sage-700">
              {lang === 'hi'
                ? `चरण ${stepIdx + 1} / ${steps.length} · गाइडेड टूर`
                : `Step ${stepIdx + 1} of ${steps.length} · Guided Tour`}
            </div>
            <h3 className="font-display text-lg font-semibold text-stone-900 mt-0.5">{title}</h3>
          </div>
          <button
            type="button"
            aria-label="Skip tour"
            onClick={() => completeTour(true)}
            className="p-1.5 text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2 text-xs leading-relaxed text-stone-700">
          <p>
            <span className="font-semibold text-stone-900">{lang === 'hi' ? 'यह क्या करता है: ' : 'What it does: '}</span>
            {what}
          </p>
          <p>
            <span className="font-semibold text-stone-900">{lang === 'hi' ? 'कब उपयोग करें: ' : 'When to use it: '}</span>
            {when}
          </p>
          <p className="bg-sage-50 border border-sage-100 rounded-xl px-3 py-2 text-sage-900">
            <span className="font-semibold">{lang === 'hi' ? 'उदाहरण: ' : 'Example: '}</span>
            {example}
          </p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100">
          <button
            type="button"
            onClick={() => completeTour(true)}
            className="text-xs font-medium text-stone-500 hover:text-stone-900 min-h-[40px] px-2 cursor-pointer"
          >
            {lang === 'hi' ? 'छोड़ें' : 'Skip tour'}
          </button>
          <div className="flex items-center gap-2">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="px-3 min-h-[40px] text-xs font-medium rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                {lang === 'hi' ? 'पीछे' : 'Back'}
              </button>
            )}
            <button
              type="button"
              onClick={() => (isLast ? completeTour(false) : setStepIdx((i) => i + 1))}
              className="px-4 min-h-[40px] text-xs font-semibold rounded-lg bg-sage-700 text-white hover:bg-sage-900 cursor-pointer"
            >
              {isLast
                ? lang === 'hi'
                  ? 'पूरा करें'
                  : 'Finish'
                : lang === 'hi'
                  ? 'आगे'
                  : 'Next'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
