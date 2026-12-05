import { CheckCircle2, Globe, Volume2 } from 'lucide-react';
import { LANGUAGE_OPTIONS, LanguageCode, t } from '../services/i18n';
import { voiceEngine } from '../services/voiceEngine';

interface LanguageSelectPageProps {
  selectedLang: LanguageCode;
  onSelect: (lang: LanguageCode) => void;
  onConfirm: () => void;
}

export function LanguageSelectPage({
  selectedLang,
  onSelect,
  onConfirm,
}: LanguageSelectPageProps) {
  const handlePick = (code: LanguageCode) => {
    voiceEngine.unlockAudio();
    onSelect(code);
    void voiceEngine.speakPrompt('lang_select_intro', code);
  };

  return (
    <div className="screen-main">
      <div className="card" style={{ textAlign: 'center', background: '#e6f4ea', borderColor: '#b7dfc0' }}>
        <Globe size={38} color="#1B5E20" />
        <h1 style={{ margin: '8px 0 4px', fontSize: '1.45rem' }}>Welcome to VanaKart</h1>
        <p style={{ margin: 0, fontWeight: 600, color: '#144718' }}>
          Choose your language / {t(selectedLang, 'choose_language')}
        </p>
      </div>

      <div className="lang-grid" role="radiogroup" aria-label="Choose your language">
        {LANGUAGE_OPTIONS.map((opt) => {
          const active = selectedLang === opt.code;
          return (
            <button
              key={opt.code}
              type="button"
              role="radio"
              aria-checked={active}
              className={`lang-card ${active ? 'selected' : ''}`}
              onClick={() => handlePick(opt.code)}
            >
              <span>{opt.displayLabel}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Volume2 size={22} color="#1B5E20" />
                {active && <CheckCircle2 size={24} color="#1B5E20" />}
              </span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          voiceEngine.unlockAudio();
          onConfirm();
        }}
      >
        <span>Continue — {t(selectedLang, 'continue')}</span>
      </button>
    </div>
  );
}
