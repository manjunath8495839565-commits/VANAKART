import { useEffect, useState } from 'react';
import { Save, ShieldCheck } from 'lucide-react';
import { ApiError, ArtisanSummary, api } from '../services/api';
import { LANGUAGE_OPTIONS, LanguageCode, t } from '../services/i18n';
import { voiceEngine } from '../services/voiceEngine';

interface ProfilePageProps {
  lang: LanguageCode;
  onUpdated: (artisan: ArtisanSummary, newLang: LanguageCode) => void;
}

export function ProfilePage({ lang, onUpdated }: ProfilePageProps) {
  const [artisanCode, setArtisanCode] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [tribe, setTribe] = useState('');
  const [village, setVillage] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [upiId, setUpiId] = useState('');
  const [preferredLang, setPreferredLang] = useState<LanguageCode>(lang);
  const [msg, setMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    void voiceEngine.speakPrompt('profile_intro', lang);
    void api.getProfile().then((p) => {
      setArtisanCode(p.artisan_code);
      setDisplayName(p.display_name);
      setTribe(p.community_tribe || '');
      setVillage(p.village || '');
      setWhatsapp(p.whatsapp_number || '');
      setUpiId(p.upi_id || '');
      setPreferredLang(p.preferred_language);
    });
  }, []);

  const handleSave = async () => {
    setErrorMsg('');
    setMsg('');
    try {
      const updated = await api.updateProfile({
        display_name: displayName.trim(),
        preferred_language: preferredLang,
        community_tribe: tribe.trim(),
        village: village.trim(),
        whatsapp_number: whatsapp.trim(),
        upi_id: upiId.trim(),
      });
      setMsg(t(preferredLang, 'save_profile') + ' ✓');
      void voiceEngine.speakPrompt('msg_profile_saved', preferredLang);
      onUpdated(updated, updated.preferred_language);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not update profile.');
    }
  };

  return (
    <div className="screen-main">
      <h1 style={{ margin: 0, fontSize: '1.3rem' }}>{t(lang, 'my_profile')}</h1>

      <div className="card" style={{ background: '#e6f4ea', borderColor: '#b7dfc0' }}>
        <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>Artisan ID</div>
        <div style={{ fontSize: '1.8rem', fontWeight: 900, letterSpacing: 3, color: '#1B5E20' }}>
          {artisanCode}
        </div>
      </div>

      {errorMsg && <div className="error-box">{errorMsg}</div>}
      {msg && <div className="success-box">{msg}</div>}

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <label className="field-label">{t(lang, 'your_name_label')}</label>
          <input
            className="text-input"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </div>

        <div>
          <label className="field-label">{t(lang, 'tribe_label')}</label>
          <input
            className="text-input"
            value={tribe}
            onChange={(e) => setTribe(e.target.value)}
          />
        </div>

        <div>
          <label className="field-label">{t(lang, 'village_label')}</label>
          <input
            className="text-input"
            value={village}
            onChange={(e) => setVillage(e.target.value)}
          />
        </div>

        <div>
          <label className="field-label">{t(lang, 'whatsapp_label')}</label>
          <input
            type="tel"
            inputMode="numeric"
            className="text-input"
            placeholder="9876543210"
            value={whatsapp}
            onChange={(e) => setWhatsapp(e.target.value)}
          />
        </div>

        <div>
          <label className="field-label">{t(lang, 'upi_label')}</label>
          <input
            className="text-input"
            placeholder="name@bank"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
          />
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: '0.88rem', color: '#4b554b' }}>
          <ShieldCheck size={20} color="#1B5E20" style={{ flexShrink: 0 }} />
          <span>
            Your WhatsApp number and UPI ID are encrypted on our server and are never shown on public product pages. They are only used for future buyer orders and payouts.
          </span>
        </div>

        <div>
          <label className="field-label">{t(lang, 'change_language')}</label>
          <select
            className="select-input"
            value={preferredLang}
            onChange={(e) => setPreferredLang(e.target.value as LanguageCode)}
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.displayLabel}
              </option>
            ))}
          </select>
        </div>
      </div>

      <button type="button" className="btn btn-primary" onClick={() => void handleSave()}>
        <Save size={22} /> {t(lang, 'save_profile')}
      </button>
    </div>
  );
}
