import { ArrowLeft, Volume2, VolumeX, WifiOff } from 'lucide-react';
import { LanguageCode, t } from '../services/i18n';
import { VoiceStatus } from '../services/voiceEngine';

interface TopShellProps {
  lang: LanguageCode;
  voiceStatus: VoiceStatus;
  isOnline: boolean;
  canGoBack?: boolean;
  onBack?: () => void;
  onRepeatVoice: () => void;
  onToggleMute: () => void;
  title?: string;
}

export function TopShell({
  lang,
  voiceStatus,
  isOnline,
  canGoBack,
  onBack,
  onRepeatVoice,
  onToggleMute,
  title,
}: TopShellProps) {
  return (
    <>
      <header className="top-bar">
        <div className="top-bar-title">
          {canGoBack && onBack && (
            <button
              type="button"
              className="icon-pill-btn"
              onClick={onBack}
              aria-label={t(lang, 'back')}
            >
              <ArrowLeft size={22} />
            </button>
          )}
          <span>{title || t(lang, 'app_name')}</span>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="icon-pill-btn"
            onClick={onRepeatVoice}
            aria-label={t(lang, 'help_listen')}
          >
            <Volume2 size={20} />
            <span>{t(lang, 'help_listen')}</span>
          </button>
          <button
            type="button"
            className="icon-pill-btn"
            onClick={onToggleMute}
            aria-label={voiceStatus.isMuted ? t(lang, 'voice_muted') : t(lang, 'voice_on')}
          >
            {voiceStatus.isMuted ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
        </div>
      </header>

      {!isOnline && (
        <div className="offline-strip" role="status">
          <WifiOff size={20} />
          <span>{t(lang, 'offline_banner')}</span>
        </div>
      )}

      {voiceStatus.activeCaption && (
        <div className="voice-caption-bar" role="status" aria-live="polite">
          <Volume2 size={20} color="#1B5E20" />
          <p className="voice-caption-text">{voiceStatus.activeCaption}</p>
        </div>
      )}
    </>
  );
}
