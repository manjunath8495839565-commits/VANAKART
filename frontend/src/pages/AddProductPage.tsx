import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  CloudOff,
  Image as ImageIcon,
  Mic,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  XCircle,
} from 'lucide-react';
import { NumericKeypad } from '../components/NumericKeypad';
import { ApiError, ArtisanSummary, Product, api } from '../services/api';
import {
  LanguageCode,
  buildLocalizedSummarySpeech,
  t,
} from '../services/i18n';
import { compressImageFile, pickSupportedAudioMimeType } from '../services/mediaUtils';
import { enqueueOfflineCapture } from '../services/offlineQueue';
import { voiceEngine } from '../services/voiceEngine';

interface AddProductPageProps {
  lang: LanguageCode;
  artisan: ArtisanSummary;
  isOnline: boolean;
  onPublished: () => void;
  onWithdrawn: () => void;
  onSavedOffline: () => void;
}

type Step = 'photo' | 'voice' | 'processing' | 'keypad_price' | 'keypad_qty' | 'review';

export function AddProductPage({
  lang,
  artisan,
  isOnline,
  onPublished,
  onWithdrawn,
  onSavedOffline,
}: AddProductPageProps) {
  const [step, setStep] = useState<Step>('photo');
  const [errorMsg, setErrorMsg] = useState('');

  // Step 1: Photo state
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string>('');
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  // Step 2: Voice state
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string>('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);

  // Step 3/4: Draft & Tribal Summary state (AI populates English title/desc/category silently)
  const [draft, setDraft] = useState<Product | null>(null);
  const [priceText, setPriceText] = useState('');
  const [qtyText, setQtyText] = useState('');
  const [unit, setUnit] = useState<string>('piece');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void voiceEngine.speakPrompt('add_photo_intro', lang);
    return () => {
      stopRecordingInternal();
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, []);

  const handlePhotoChosen = async (file?: File) => {
    if (!file) return;
    setErrorMsg('');
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
      setErrorMsg(t(lang, 'err_invalid_image' as never) || 'Invalid photo');
      void voiceEngine.speakPrompt('err_invalid_image', lang);
      return;
    }
    try {
      const compressed = await compressImageFile(file);
      if (compressed.size > 5 * 1024 * 1024) {
        setErrorMsg(t(lang, 'err_invalid_image' as never) || 'Photo too large');
        void voiceEngine.speakPrompt('err_invalid_image', lang);
        return;
      }
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
      setImageBlob(compressed);
      setImagePreviewUrl(URL.createObjectURL(compressed));
    } catch {
      void voiceEngine.speakPrompt('err_invalid_image', lang);
    }
  };

  const stopRecordingInternal = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  };

  const startRecording = async () => {
    setErrorMsg('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      void voiceEngine.speakPrompt('err_mic_denied', lang);
      return;
    }
    try {
      voiceEngine.stop();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const finalBlob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (finalBlob.size < 120) {
          setErrorMsg(t(lang, 'err_short_audio'));
          void voiceEngine.speakPrompt('err_unclear_audio', lang);
          return;
        }
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        setAudioBlob(finalBlob);
        setAudioUrl(URL.createObjectURL(finalBlob));
      };

      setSeconds(0);
      setRecording(true);
      recorder.start(250);

      let elapsed = 0;
      timerRef.current = window.setInterval(() => {
        elapsed += 1;
        setSeconds(elapsed);
        if (elapsed >= 15) {
          stopRecordingInternal();
        }
      }, 1000);
    } catch {
      void voiceEngine.speakPrompt('err_mic_denied', lang);
    }
  };

  const playReviewSummary = (
    hasPhoto: boolean,
    pText: string,
    qText: string,
    u: string
  ) => {
    const summaryText = buildLocalizedSummarySpeech(lang, hasPhoto, pText, qText, u);
    void voiceEngine.speakSummary(summaryText, lang, 'add_review_action_prompt');
  };

  const handleSaveOffline = async () => {
    setErrorMsg('');
    const idempotencyKey = crypto.randomUUID();
    await enqueueOfflineCapture({
      idempotencyKey,
      artisanCode: artisan.artisan_code,
      sourceLanguage: lang,
      priceInr: priceText ? Number(priceText) : undefined,
      quantity: qtyText ? Number(qtyText) : undefined,
      unit,
      imageBlob: imageBlob || undefined,
      audioBlob: audioBlob || undefined,
      status: 'pending_sync',
      attempts: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    void voiceEngine.speakPrompt('msg_saved_offline', lang);
    onSavedOffline();
  };

  const handleProcessOnline = async () => {
    setErrorMsg('');
    if (!isOnline) {
      await handleSaveOffline();
      return;
    }
    setStep('processing');
    void voiceEngine.speakPrompt('add_processing', lang);

    try {
      let current = draft;
      if (!current) {
        current = await api.createDraft({
          idempotency_key: crypto.randomUUID(),
          source_language: lang,
          unit: 'piece',
        });
      }
      if (imageBlob) {
        current = await api.uploadImage(current.id, imageBlob);
      }
      if (audioBlob) {
        current = await api.uploadVoiceDraft(current.id, audioBlob, lang);
      }

      const nextPrice = current.price_inr != null ? String(Math.round(current.price_inr)) : '';
      const nextQty = current.quantity != null ? String(current.quantity) : '';
      const nextUnit = current.unit || 'piece';

      setDraft(current);
      setPriceText(nextPrice);
      setQtyText(nextQty);
      setUnit(nextUnit);

      if (!nextPrice || Number(nextPrice) <= 0) {
        setStep('keypad_price');
        void voiceEngine.speakPrompt('prompt_missing_price', lang);
      } else if (!nextQty || Number(nextQty) < 1) {
        setStep('keypad_qty');
        void voiceEngine.speakPrompt('prompt_missing_qty', lang);
      } else {
        setStep('review');
        playReviewSummary(current.images.length > 0, nextPrice, nextQty, nextUnit);
      }
    } catch (err) {
      setStep('voice');
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
        if (err.code === 'VOICE_PROCESSING_FAILED') {
          void voiceEngine.speakPrompt('err_unclear_audio', lang);
        }
      } else {
        void voiceEngine.speakPrompt('err_network', lang);
      }
    }
  };

  const handleProceedPublish = async () => {
    if (!draft) return;
    setErrorMsg('');
    if (!priceText || Number(priceText) <= 0) {
      setStep('keypad_price');
      void voiceEngine.speakPrompt('prompt_missing_price', lang);
      return;
    }
    if (!qtyText || Number(qtyText) < 1) {
      setStep('keypad_qty');
      void voiceEngine.speakPrompt('prompt_missing_qty', lang);
      return;
    }

    setSaving(true);
    try {
      await api.updateProduct(draft.id, {
        title_en: draft.title_en?.trim() || 'Handcrafted Tribal Product',
        price_inr: Number(priceText),
        quantity: Number(qtyText),
        unit,
        use_cleaned_as_primary: Boolean(draft.images[0]?.cleaned_url),
      });
      await api.publishProduct(draft.id);
      void voiceEngine.speakPrompt('msg_product_published', lang);
      onPublished();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : t(lang, 'err_publish_failed'));
    } finally {
      setSaving(false);
    }
  };

  const handleWithdraw = async () => {
    setSaving(true);
    setErrorMsg('');
    try {
      if (draft) {
        await api.deleteProduct(draft.id);
      }
      void voiceEngine.speakPrompt('msg_product_withdrawn', lang);
      onWithdrawn();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : t(lang, 'err_publish_failed'));
    } finally {
      setSaving(false);
    }
  };

  const unitKey = (`unit_${unit}` as keyof ReturnType<typeof Object>) || 'unit_piece';
  const localizedUnit = t(lang, unitKey as Parameters<typeof t>[1]);

  return (
    <div className="screen-main">
      {errorMsg && (
        <div className="error-box" role="alert">
          {errorMsg}
        </div>
      )}

      {step === 'photo' && (
        <>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{t(lang, 'step_photo')}</h1>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => void handlePhotoChosen(e.target.files?.[0])}
          />
          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => void handlePhotoChosen(e.target.files?.[0])}
          />

          {imagePreviewUrl ? (
            <div className="card">
              <img src={imagePreviewUrl} alt={t(lang, 'photo_ready')} className="photo-frame" />
              <div className="btn-row" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => cameraInputRef.current?.click()}
                >
                  <RefreshCw size={22} /> {t(lang, 'retake_photo')}
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setStep('voice');
                    void voiceEngine.speakPrompt('add_voice_intro', lang);
                  }}
                >
                  {t(lang, 'next_voice')}
                </button>
              </div>
            </div>
          ) : (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 74, fontSize: '1.15rem' }}
                onClick={() => cameraInputRef.current?.click()}
              >
                <Camera size={28} /> {t(lang, 'take_photo')}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: 68 }}
                onClick={() => galleryInputRef.current?.click()}
              >
                <ImageIcon size={26} /> {t(lang, 'choose_gallery')}
              </button>
            </div>
          )}
        </>
      )}

      {step === 'voice' && (
        <>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{t(lang, 'step_voice')}</h1>

          <div className="card" style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: '1.75rem', fontWeight: 900, color: recording ? '#b91c1c' : '#1B5E20' }}>
              {recording && <span className="pulse-dot" style={{ marginRight: 10 }} />}
              {seconds}s / 15s
            </div>

            {!recording ? (
              <button
                type="button"
                className="btn btn-accent"
                style={{ minHeight: 78, fontSize: '1.2rem' }}
                onClick={() => void startRecording()}
              >
                <Mic size={30} /> {audioBlob ? t(lang, 'record_again') : t(lang, 'record_start')}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-danger"
                style={{ minHeight: 78, fontSize: '1.2rem' }}
                onClick={stopRecordingInternal}
              >
                <Square size={28} /> {t(lang, 'record_stop')}
              </button>
            )}

            {audioUrl && !recording && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  const a = new Audio(audioUrl);
                  void a.play();
                }}
              >
                <Play size={22} /> {t(lang, 'record_replay')}
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {isOnline && (
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 68, fontSize: '1.15rem' }}
                disabled={recording || !audioBlob}
                onClick={() => void handleProcessOnline()}
              >
                <Sparkles size={24} /> {t(lang, 'process_ai')}
              </button>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              disabled={recording || (!audioBlob && !imageBlob)}
              onClick={() => void handleSaveOffline()}
            >
              <CloudOff size={22} /> {t(lang, 'save_offline')}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setStep('photo')}
            >
              <RotateCcw size={20} /> {t(lang, 'back')}
            </button>
          </div>
        </>
      )}

      {step === 'processing' && (
        <div className="card" style={{ textAlign: 'center', padding: 32 }}>
          <Sparkles size={48} color="#1B5E20" />
          <h2 style={{ margin: '14px 0 8px' }}>{t(lang, 'process_ai')}</h2>
          <p style={{ margin: 0, color: '#4b554b', fontWeight: 700, fontSize: '1.05rem' }}>
            {t(lang, 'processing_desc')}
          </p>
        </div>
      )}

      {step === 'keypad_price' && (
        <>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{t(lang, 'step_keypad_price')}</h1>
          <div className="card" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#1B5E20', marginBottom: 10 }}>
              ₹ {priceText || '0'}
            </div>
            <NumericKeypad
              value={priceText}
              maxLength={6}
              onChange={setPriceText}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ minHeight: 68 }}
            disabled={!priceText || Number(priceText) <= 0}
            onClick={() => {
              if (!qtyText || Number(qtyText) < 1) {
                setStep('keypad_qty');
                void voiceEngine.speakPrompt('prompt_missing_qty', lang);
              } else {
                setStep('review');
                playReviewSummary(Boolean(draft?.images.length), priceText, qtyText, unit);
              }
            }}
          >
            {t(lang, 'continue')}
          </button>
        </>
      )}

      {step === 'keypad_qty' && (
        <>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{t(lang, 'step_keypad_qty')}</h1>
          <div className="card" style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#1B5E20', marginBottom: 10 }}>
              {qtyText || '0'} {localizedUnit}
            </div>
            <NumericKeypad
              value={qtyText}
              maxLength={4}
              onChange={setQtyText}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ minHeight: 68 }}
            disabled={!qtyText || Number(qtyText) < 1}
            onClick={() => {
              setStep('review');
              playReviewSummary(Boolean(draft?.images.length), priceText, qtyText, unit);
            }}
          >
            {t(lang, 'continue')}
          </button>
        </>
      )}

      {step === 'review' && draft && (
        <>
          <h1 style={{ margin: 0, fontSize: '1.35rem' }}>{t(lang, 'step_review')}</h1>

          <button
            type="button"
            className="btn btn-secondary"
            style={{ background: '#e6f4ea', borderColor: '#86efac', color: '#14532d' }}
            onClick={() =>
              playReviewSummary(draft.images.length > 0, priceText, qtyText, unit)
            }
          >
            <Volume2 size={24} /> {t(lang, 'listen_summary')}
          </button>

          {draft.images.length > 0 && (
            <div className="card" style={{ padding: 10, textAlign: 'center' }}>
              <img
                src={draft.images[0].cleaned_url || draft.images[0].original_url}
                alt={t(lang, 'photo_ready')}
                className="photo-frame"
              />
            </div>
          )}

          <div className="btn-row">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ flexDirection: 'column', gap: 4, padding: 12, minHeight: 82 }}
              onClick={() => {
                setStep('keypad_price');
                void voiceEngine.speakPrompt('prompt_missing_price', lang);
              }}
            >
              <span style={{ fontSize: '0.9rem', color: '#4b554b' }}>{t(lang, 'price_short')}</span>
              <span style={{ fontSize: '1.65rem', fontWeight: 900, color: '#1B5E20' }}>
                ₹ {priceText || '0'}
              </span>
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              style={{ flexDirection: 'column', gap: 4, padding: 12, minHeight: 82 }}
              onClick={() => {
                setStep('keypad_qty');
                void voiceEngine.speakPrompt('prompt_missing_qty', lang);
              }}
            >
              <span style={{ fontSize: '0.9rem', color: '#4b554b' }}>{t(lang, 'qty_short')}</span>
              <span style={{ fontSize: '1.65rem', fontWeight: 900, color: '#1B5E20' }}>
                {qtyText || '0'} {localizedUnit}
              </span>
            </button>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            style={{ minHeight: 72, fontSize: '1.2rem' }}
            disabled={saving}
            onClick={() => void handleProceedPublish()}
          >
            <CheckCircle2 size={28} /> {t(lang, 'proceed_publish')}
          </button>

          <button
            type="button"
            className="btn btn-danger"
            style={{ minHeight: 66, fontSize: '1.1rem', background: '#b91c1c', color: '#ffffff', borderColor: '#991b1b' }}
            disabled={saving}
            onClick={() => void handleWithdraw()}
          >
            <XCircle size={26} /> {t(lang, 'withdraw_discard')}
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            disabled={saving}
            onClick={() => {
              setStep('voice');
              void voiceEngine.speakPrompt('add_voice_intro', lang);
            }}
          >
            <Mic size={20} /> {t(lang, 'record_again')}
          </button>
        </>
      )}
    </div>
  );
}
