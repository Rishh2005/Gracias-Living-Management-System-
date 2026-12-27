import { useState } from 'react';
import { AlertTriangle, Coffee, Image as ImageIcon, LogOut, Mic, Phone, Volume2 } from 'lucide-react';
import type { AppStatePayload } from '../types';
import { useApp } from '../contexts/AppContext';
import { groqAssistantApi, triggerResidentSos } from '../lib/portalApi';
import gardenTeaImg from '../assets/images/garden_morning_tea_1798366748891.jpg';
import mehtaImg from '../assets/images/resident_mehta_portrait_1798366749365.jpg';

export function ResidentWorkspace({ state }: { state: AppStatePayload }) {
  const { token, user, lang, speakText, logout } = useApp();
  const [sosSent, setSosSent] = useState<string | null>(null);
  const [sosBusy, setSosBusy] = useState(false);
  const [showPhotos, setShowPhotos] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState<string | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const resident = state.residents[0];
  const name = resident?.preferredName || user?.fullName || 'Mehta ji';

  const handleSos = async () => {
    if (!token || sosBusy) return;
    setSosBusy(true);
    try {
      const res = await triggerResidentSos(token, `${name} tapped Resident Portal SOS button`);
      setSosSent(res.message);
      speakText(
        lang === 'hi'
          ? 'नर्स को सूचना भेज दी गई है। कृपया आराम से बैठें, वे अभी आ रही हैं।'
          : 'Your nurse has been alerted. Please sit comfortably, help is on the way.',
        lang
      );
    } finally {
      setSosBusy(false);
    }
  };

  const handleReadMyDay = () => {
    const textHi = `नमस्ते ${name}। सुबह 7 बजे आपकी पसंद की इलायची अदरक चाय तैयार है। दोपहर 1 बजे ताज़ा शाकाहारी भोजन और शाम 5 बजे बगीचे में शांत संगीत का समय है।`;
    const textEn = `Good day ${name}. Your morning tea is served at 7 AM, fresh vegetarian lunch at 1 PM, and peaceful music in the garden at 5 PM. Our nurses are here 24 hours a day.`;
    speakText(lang === 'hi' ? textHi : textEn, lang);
  };

  const askQuestion = async (text: string) => {
    if (!token || !text.trim() || asking) return;
    setQuestion(text);
    setAsking(true);
    setAskError(null);
    setReply(null);
    try {
      const res = await groqAssistantApi(token, text, lang);
      setReply(res.reply);
      speakText(res.reply, lang);
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Unable to connect right now');
    } finally {
      setAsking(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    await askQuestion(question);
  };

  return (
    <div className="min-h-[calc(100vh-44px)] bg-white text-stone-950 px-4 py-6 pb-24">
      <div className="max-w-2xl mx-auto space-y-6">
        {/* Simple Greeting */}
        <header className="flex items-start sm:items-center justify-between gap-3 border-b-2 border-stone-900 pb-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-4xl font-semibold text-stone-950 leading-tight">
              {lang === 'hi' ? `नमस्ते, ${name}` : `Hello, ${name}`}
            </h1>
            <p className="text-base sm:text-lg text-stone-700 mt-1">
              {lang === 'hi'
                ? `${resident?.branchId === 'zinnia' ? 'ज़िनिया' : resident?.branchId === 'jasmine' ? 'जैस्मीन' : 'ब्लॉसम'} होम · कमरा ${resident?.roomNumber || '204'}`
                : `${resident?.branchId ? resident.branchId.charAt(0).toUpperCase() + resident.branchId.slice(1) : 'Blossom'} Home · Room ${resident?.roomNumber || '204'}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => logout('resident')}
            className="inline-flex items-center gap-1.5 px-3.5 min-h-[48px] rounded-2xl border-2 border-stone-900 text-sm sm:text-base font-bold cursor-pointer hover:bg-stone-100 shrink-0 whitespace-nowrap"
          >
            <LogOut className="w-5 h-5 shrink-0" />
            <span>{lang === 'hi' ? 'बाहर' : 'Exit'}</span>
          </button>
        </header>

        {/* Primary Giant SOS Button */}
        <button
          type="button"
          data-tour="resident-sos"
          onClick={handleSos}
          disabled={sosBusy}
          className="w-full min-h-[112px] rounded-3xl bg-red-700 hover:bg-red-800 text-white border-4 border-red-950 p-6 flex items-center justify-center gap-4 text-2xl sm:text-3xl font-bold shadow-md cursor-pointer"
        >
          <AlertTriangle className="w-10 h-10 shrink-0" aria-hidden="true" />
          <span>
            {lang === 'hi' ? 'SOS · नर्स को बुलाएं' : 'SOS · Call Nurse Now'}
          </span>
        </button>

        {sosSent && (
          <div
            role="alert"
            className="rounded-2xl border-2 border-emerald-700 bg-emerald-50 p-5 text-lg font-semibold text-emerald-950"
          >
            {lang === 'hi'
              ? 'नर्स और फ्लोर सुपरवाइजर को तुरंत सूचना भेज दी गई है।'
              : sosSent}
          </div>
        )}

        {/* Extra-Large Simple Action Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            data-tour="resident-read"
            onClick={handleReadMyDay}
            className="min-h-[108px] rounded-3xl bg-sage-700 hover:bg-sage-900 text-white p-5 flex items-center gap-4 text-left cursor-pointer"
          >
            <Volume2 className="w-9 h-9 shrink-0" aria-hidden="true" />
            <div>
              <div className="text-xl font-bold">
                {lang === 'hi' ? 'मेरा आज का दिन सुनें' : 'Read My Day Aloud'}
              </div>
              <div className="text-sm text-sage-100 mt-0.5">
                {lang === 'hi' ? 'चाय, भोजन और समय' : 'Tea, meals & schedule'}
              </div>
            </div>
          </button>

          <button
            type="button"
            data-tour="resident-family"
            onClick={() => setShowPhotos((v) => !v)}
            className="min-h-[108px] rounded-3xl bg-amber-100 hover:bg-amber-200 text-stone-950 border-2 border-stone-900 p-5 flex items-center gap-4 text-left cursor-pointer"
          >
            <ImageIcon className="w-9 h-9 shrink-0" aria-hidden="true" />
            <div>
              <div className="text-xl font-bold">
                {lang === 'hi' ? 'मेरे परिवार की फ़ोटो' : 'My Family Photos'}
              </div>
              <div className="text-sm text-stone-800 mt-0.5">
                {lang === 'hi' ? 'यादगार तस्वीरें देखें' : 'View home & tea moments'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setVoiceOpen((v) => !v)}
            className="min-h-[96px] rounded-3xl bg-stone-100 hover:bg-stone-200 text-stone-950 border-2 border-stone-900 p-5 flex items-center gap-4 text-left cursor-pointer"
          >
            <Mic className="w-8 h-8 shrink-0" aria-hidden="true" />
            <div className="text-xl font-bold">
              {lang === 'hi' ? 'बोलकर प्रश्न पूछें' : 'Ask a Question'}
            </div>
          </button>

          <a
            href="tel:+919811010001"
            className="min-h-[96px] rounded-3xl bg-stone-100 hover:bg-stone-200 text-stone-950 border-2 border-stone-900 p-5 flex items-center gap-4 text-left"
          >
            <Phone className="w-8 h-8 shrink-0" aria-hidden="true" />
            <div className="text-xl font-bold">
              {lang === 'hi' ? 'परिवार को कॉल करें' : 'Call My Family'}
            </div>
          </a>
        </div>

        {/* Simple Tea & Meal Schedule */}
        <section className="rounded-3xl border-2 border-stone-900 bg-[#faf8f4] p-6 space-y-3">
          <div className="flex items-center gap-3">
            <Coffee className="w-7 h-7 text-amber-800" aria-hidden="true" />
            <h2 className="font-display text-2xl font-semibold">
              {lang === 'hi' ? 'आज की चाय और भोजन' : "Today's Tea & Meals"}
            </h2>
          </div>
          <ul className="space-y-2.5 text-lg text-stone-900 font-medium">
            <li>7:00 AM — {resident?.lifeStory.favoriteTea || 'Cardamom Ginger Tea'}</li>
            <li>9:00 AM — {lang === 'hi' ? 'गर्म नाश्ता' : 'Warm Breakfast'}</li>
            <li>1:00 PM — {lang === 'hi' ? 'ताज़ा शाकाहारी भोजन' : 'Fresh Vegetarian Lunch'}</li>
            <li>5:00 PM — {lang === 'hi' ? 'बगीचे में चाय और संगीत' : 'Garden Tea & Calming Music'}</li>
          </ul>
        </section>

        {voiceOpen && (
          <form onSubmit={handleAsk} className="rounded-3xl border-2 border-stone-900 p-5 space-y-3 bg-white">
            <label className="block text-lg font-bold">
              {lang === 'hi' ? 'अपना सवाल लिखें या चुनें' : 'Ask our Care Assistant'}
            </label>
            <div className="flex flex-wrap gap-2">
              {(lang === 'hi'
                ? ['शाम की चाय कितने बजे है?', 'आज का संगीत और कमरा नंबर क्या है?']
                : ['When is evening tea?', 'What music & tea do I enjoy?']
              ).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={asking}
                  onClick={() => askQuestion(chip)}
                  className="px-3.5 py-2 rounded-xl border-2 border-stone-700 bg-stone-50 text-base font-semibold cursor-pointer"
                >
                  {chip}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={lang === 'hi' ? 'शाम की चाय कब है?' : 'When is evening tea?'}
              className="w-full min-h-[56px] px-4 rounded-2xl border-2 border-stone-900 text-lg"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="w-full min-h-[56px] rounded-2xl bg-sage-700 text-white text-lg font-bold cursor-pointer disabled:opacity-60"
            >
              {asking
                ? lang === 'hi'
                  ? 'सोच रहे हैं…'
                  : 'Getting Answer…'
                : lang === 'hi'
                  ? 'उत्तर सुनें'
                  : 'Get Spoken Answer'}
            </button>
            {askError && <div className="text-sm text-amber-900 bg-amber-50 p-3 rounded-xl border border-amber-300">{askError}</div>}
            {reply && <div className="text-lg text-stone-950 bg-sage-50 p-4 rounded-2xl border border-sage-300">{reply}</div>}
          </form>
        )}

        {showPhotos && (
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl overflow-hidden border-2 border-stone-900">
              <img src={mehtaImg} alt="Ramesh Chandra Mehta smiling portrait" className="w-full h-56 object-cover" />
              <div className="p-3 text-base font-semibold text-center bg-white">
                {lang === 'hi' ? 'हमारे अपने घर में' : 'Morning at Blossom Home'}
              </div>
            </div>
            <div className="rounded-2xl overflow-hidden border-2 border-stone-900">
              <img src={gardenTeaImg} alt="Morning tea tray in the sunny garden" className="w-full h-56 object-cover" />
              <div className="p-3 text-base font-semibold text-center bg-white">
                {lang === 'hi' ? 'सुबह 7 बजे की चाय' : '7 AM Garden Tea'}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
