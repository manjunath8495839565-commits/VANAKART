import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import {
  Camera,
  CheckCircle2,
  Download,
  KeyRound,
  LogIn,
  QrCode,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { NumericKeypad } from '../components/NumericKeypad';
import { ApiError, ArtisanSummary, api } from '../services/api';
import { LanguageCode, t } from '../services/i18n';
import {
  SavedArtisanCard,
  listLocalProfileCards,
  saveLocalProfileCard,
} from '../services/offlineQueue';
import { voiceEngine } from '../services/voiceEngine';

interface PinAuthPageProps {
  lang: LanguageCode;
  onAuthenticated: (artisan: ArtisanSummary) => void;
  onChangeLanguage: () => void;
}

type AuthMode = 'login' | 'register' | 'recover' | 'created_card';

export function PinAuthPage({
  lang,
  onAuthenticated,
  onChangeLanguage,
}: PinAuthPageProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [savedCards, setSavedCards] = useState<SavedArtisanCard[]>([]);
  const [artisanCode, setArtisanCode] = useState('');
  const [pin, setPin] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [village, setVillage] = useState('');
  const [tribe, setTribe] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Registration receipt
  const [createdArtisan, setCreatedArtisan] = useState<ArtisanSummary | null>(null);
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');

  // QR Scanner
  const [scanningQr, setScanningQr] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    void listLocalProfileCards().then((cards) => {
      setSavedCards(cards);
      if (cards.length > 0) {
        setArtisanCode(cards[0].artisanCode);
      }
    });
    void voiceEngine.speakPrompt('auth_intro', lang);
    return () => stopQrScanner();
  }, []);

  const stopQrScanner = () => {
    if (scanTimerRef.current) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setScanningQr(false);
  };

  const startQrScanner = async () => {
    setErrorMsg('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Camera QR scanner is not supported on this browser. Enter your 6-digit ID below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanningQr(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 80);

      const canvas = document.createElement('canvas');
      scanTimerRef.current = window.setInterval(() => {
        const video = videoRef.current;
        if (!video || video.readyState < 2) return;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height);
        if (decoded?.data) {
          const match = decoded.data.match(/(\d{6})/);
          if (match) {
            setArtisanCode(match[1]);
            stopQrScanner();
          }
        }
      }, 300);
    } catch {
      setErrorMsg('Camera permission denied. Please enter your 6-digit Artisan ID.');
      void voiceEngine.speakPrompt('err_camera_denied', lang);
    }
  };

  const handleLogin = async () => {
    setErrorMsg('');
    setInfoMsg('');
    if (artisanCode.length !== 6 || pin.length !== 4) {
      setErrorMsg('Enter your 6-digit Artisan ID and 4-digit PIN.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.login({ artisan_code: artisanCode, pin });
      await saveLocalProfileCard({
        artisanCode: res.artisan.artisan_code,
        displayName: res.artisan.display_name,
        preferredLanguage: res.artisan.preferred_language,
        village: res.artisan.village,
        lastUsedAt: Date.now(),
      });
      void voiceEngine.speakPrompt('msg_login_success', lang);
      onAuthenticated(res.artisan);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'ACCOUNT_LOCKED') {
          setErrorMsg(err.message);
          void voiceEngine.speakPrompt('err_locked', lang);
        } else {
          const extra =
            typeof err.payload.attempts_remaining === 'number'
              ? ` (${err.payload.attempts_remaining} attempts left)`
              : '';
          setErrorMsg(err.message + extra);
          void voiceEngine.speakPrompt('err_wrong_pin', lang);
        }
      } else {
        setErrorMsg('Network error. Please check your connection.');
        void voiceEngine.speakPrompt('err_network', lang);
      }
      setPin('');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async () => {
    setErrorMsg('');
    if (!displayName.trim()) {
      setErrorMsg('Please enter your name.');
      return;
    }
    if (pin.length !== 4) {
      setErrorMsg('Please choose a 4-digit PIN.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.register({
        display_name: displayName.trim(),
        preferred_language: lang,
        pin,
        village: village.trim() || undefined,
        community_tribe: tribe.trim() || undefined,
      });
      await saveLocalProfileCard({
        artisanCode: res.artisan.artisan_code,
        displayName: res.artisan.display_name,
        preferredLanguage: res.artisan.preferred_language,
        village: res.artisan.village,
        lastUsedAt: Date.now(),
      });
      const qr = await QRCode.toDataURL(`VANAKART:${res.artisan.artisan_code}`, {
        width: 220,
        margin: 2,
      });
      setQrDataUrl(qr);
      setCreatedArtisan(res.artisan);
      setIssuedRecoveryCode(res.recovery_code);
      setMode('created_card');
      void voiceEngine.speakPrompt('msg_account_created', lang);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Could not create account. Please check internet connection.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverPin = async () => {
    setErrorMsg('');
    setInfoMsg('');
    if (artisanCode.length !== 6 || recoveryCode.trim().length < 6 || pin.length !== 4) {
      setErrorMsg('Enter your 6-digit Artisan ID, Recovery Code, and a new 4-digit PIN.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.recoverPin({
        artisan_code: artisanCode,
        recovery_code: recoveryCode.trim().toUpperCase(),
        new_pin: pin,
      });
      setInfoMsg(`PIN updated! Save new recovery code: ${res.new_recovery_code}`);
      setPin('');
      setRecoveryCode('');
      setMode('login');
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Recovery failed.');
    } finally {
      setBusy(false);
    }
  };

  if (mode === 'created_card' && createdArtisan) {
    return (
      <div className="screen-main">
        <div className="success-box" style={{ textAlign: 'center' }}>
          <CheckCircle2 size={34} />
          <h2 style={{ margin: '6px 0' }}>{t(lang, 'save_id_warning')}</h2>
        </div>

        <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '0.95rem', color: '#4b554b', fontWeight: 700 }}>
            {createdArtisan.display_name}
          </div>
          <div style={{ fontSize: '2.2rem', fontWeight: 900, letterSpacing: 4, color: '#1B5E20', margin: '6px 0' }}>
            {createdArtisan.artisan_code}
          </div>
          {qrDataUrl && (
            <div style={{ margin: '10px 0' }}>
              <img src={qrDataUrl} alt="Artisan QR Card" style={{ width: 170, height: 170 }} />
              <div>
                <a
                  href={qrDataUrl}
                  download={`vanakart-id-${createdArtisan.artisan_code}.png`}
                  className="btn btn-secondary"
                  style={{ marginTop: 8, textDecoration: 'none' }}
                >
                  <Download size={20} /> Save ID Card
                </a>
              </div>
            </div>
          )}
          <div className="warning-box" style={{ marginTop: 12 }}>
            <div>{t(lang, 'recovery_code_label')}:</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 900, letterSpacing: 2 }}>
              {issuedRecoveryCode}
            </div>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onAuthenticated(createdArtisan)}
        >
          {t(lang, 'go_to_dashboard')}
        </button>
      </div>
    );
  }

  return (
    <div className="screen-main">
      {errorMsg && (
        <div className="error-box" role="alert">
          {errorMsg}
        </div>
      )}
      {infoMsg && (
        <div className="success-box" role="status">
          {infoMsg}
        </div>
      )}

      {mode === 'login' && (
        <>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{t(lang, 'login_title')}</h1>

          {savedCards.length > 0 && (
            <div className="card">
              <div className="field-label">{t(lang, 'saved_profiles')}</div>
              <div className="chip-wrap">
                {savedCards.map((c) => (
                  <button
                    key={c.artisanCode}
                    type="button"
                    className={`chip-btn ${artisanCode === c.artisanCode ? 'active' : ''}`}
                    onClick={() => {
                      setArtisanCode(c.artisanCode);
                      setPin('');
                    }}
                  >
                    <UserCheck size={16} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                    {c.displayName} ({c.artisanCode})
                  </button>
                ))}
              </div>
            </div>
          )}

          {scanningQr ? (
            <div className="card">
              <video ref={videoRef} style={{ width: '100%', borderRadius: 12 }} playsInline muted />
              <button
                type="button"
                className="btn btn-secondary"
                style={{ marginTop: 10 }}
                onClick={stopQrScanner}
              >
                <X size={20} /> Close Scanner
              </button>
            </div>
          ) : (
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span className="field-label" style={{ margin: 0 }}>{t(lang, 'artisan_id_label')}</span>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={startQrScanner}
                >
                  <QrCode size={16} style={{ marginRight: 6, verticalAlign: 'middle' }} />
                  {t(lang, 'scan_qr')}
                </button>
              </div>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={6}
                className="text-input"
                placeholder="123456"
                value={artisanCode}
                onChange={(e) => setArtisanCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </div>
          )}

          <div className="card">
            <NumericKeypad
              label={t(lang, 'enter_pin_label')}
              value={pin}
              maxLength={4}
              maskDigits
              onChange={setPin}
            />
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || artisanCode.length !== 6 || pin.length !== 4}
            onClick={handleLogin}
          >
            <LogIn size={22} /> {t(lang, 'login_title')}
          </button>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setMode('register');
                setPin('');
                setErrorMsg('');
                void voiceEngine.speakPrompt('register_intro', lang);
              }}
            >
              <UserPlus size={20} /> {t(lang, 'switch_to_register')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setMode('recover');
                setPin('');
                setErrorMsg('');
              }}
            >
              <KeyRound size={20} /> {t(lang, 'forgot_pin')}
            </button>
          </div>
        </>
      )}

      {mode === 'register' && (
        <>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{t(lang, 'register_title')}</h1>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="field-label" htmlFor="reg-name">{t(lang, 'your_name_label')} *</label>
              <input
                id="reg-name"
                className="text-input"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Lakshmi Devi"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="reg-village">{t(lang, 'village_label')}</label>
              <input
                id="reg-village"
                className="text-input"
                value={village}
                onChange={(e) => setVillage(e.target.value)}
              />
            </div>
            <div>
              <label className="field-label" htmlFor="reg-tribe">{t(lang, 'tribe_label')}</label>
              <input
                id="reg-tribe"
                className="text-input"
                value={tribe}
                onChange={(e) => setTribe(e.target.value)}
              />
            </div>
          </div>

          <div className="card">
            <NumericKeypad
              label={t(lang, 'create_pin_label')}
              value={pin}
              maxLength={4}
              maskDigits
              onChange={setPin}
            />
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !displayName.trim() || pin.length !== 4}
            onClick={handleRegister}
          >
            <UserPlus size={22} /> {t(lang, 'register_title')}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setMode('login');
              setPin('');
              setErrorMsg('');
            }}
          >
            {t(lang, 'switch_to_login')}
          </button>
        </>
      )}

      {mode === 'recover' && (
        <>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{t(lang, 'recover_pin_title')}</h1>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label className="field-label">{t(lang, 'artisan_id_label')}</label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={6}
                className="text-input"
                value={artisanCode}
                onChange={(e) => setArtisanCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </div>
            <div>
              <label className="field-label">{t(lang, 'recovery_code_label')}</label>
              <input
                className="text-input"
                placeholder="ABCD-2345"
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
              />
            </div>
          </div>

          <div className="card">
            <NumericKeypad
              label={t(lang, 'create_pin_label')}
              value={pin}
              maxLength={4}
              maskDigits
              onChange={setPin}
            />
          </div>

          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={handleRecoverPin}
          >
            <KeyRound size={20} /> {t(lang, 'recover_pin_title')}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setMode('login');
              setPin('');
              setErrorMsg('');
            }}
          >
            {t(lang, 'back')}
          </button>
        </>
      )}

      <button type="button" className="btn btn-secondary" onClick={onChangeLanguage}>
        <Camera size={18} style={{ display: 'none' }} />
        {t(lang, 'change_language')}
      </button>
    </div>
  );
}
