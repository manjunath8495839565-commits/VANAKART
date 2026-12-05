import { getVoicePromptText, LANGUAGE_OPTIONS, LanguageCode, VoicePromptKey } from './i18n';

export interface VoiceStatus {
  isSpeaking: boolean;
  isMuted: boolean;
  activeCaption: string;
  dynamicTtsSupported: boolean;
  playbackMode: 'idle' | 'audio_file' | 'speech_synthesis' | 'text_fallback';
}

type Listener = (status: VoiceStatus) => void;

class VoiceGuidanceEngine {
  private audioEl: HTMLAudioElement | null = null;
  private status: VoiceStatus = {
    isSpeaking: false,
    isMuted: false,
    activeCaption: '',
    dynamicTtsSupported: false,
    playbackMode: 'idle',
  };
  private listeners = new Set<Listener>();
  private unlocked = false;

  constructor() {
    try {
      this.status.isMuted = localStorage.getItem('vanakart_voice_muted') === 'true';
    } catch {
      // ignore
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = () => {
        this.notify();
      };
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener({ ...this.status });
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    const snapshot = { ...this.status };
    this.listeners.forEach((fn) => fn(snapshot));
  }

  unlockAudio(): void {
    if (this.unlocked || typeof window === 'undefined') return;
    this.unlocked = true;
    try {
      const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
    } catch {
      // AudioContext optional
    }
  }

  setMuted(muted: boolean): void {
    this.status.isMuted = muted;
    try {
      localStorage.setItem('vanakart_voice_muted', String(muted));
    } catch {
      // ignore
    }
    if (muted) {
      this.stop();
    } else {
      this.notify();
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.status.isMuted);
    return this.status.isMuted;
  }

  stop(): void {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.currentTime = 0;
      this.audioEl = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    this.status.isSpeaking = false;
    this.status.playbackMode = 'idle';
    this.notify();
  }

  isSpeechSynthesisSupported(lang: LanguageCode): boolean {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return false;
    const opt = LANGUAGE_OPTIONS.find((l) => l.code === lang);
    const bcp = opt?.bcp47 || 'en-IN';
    const prefix = lang.toLowerCase();
    return voices.some((v) => {
      const norm = v.lang.replace('_', '-').toLowerCase();
      return norm === bcp.toLowerCase() || norm.startsWith(`${prefix}-`) || norm === prefix;
    });
  }

  private findMatchingVoice(lang: LanguageCode): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    const opt = LANGUAGE_OPTIONS.find((l) => l.code === lang);
    const bcp = (opt?.bcp47 || 'en-IN').toLowerCase();
    const prefix = lang.toLowerCase();

    return (
      voices.find((v) => v.lang.replace('_', '-').toLowerCase() === bcp) ||
      voices.find((v) => v.lang.replace('_', '-').toLowerCase().startsWith(`${prefix}-`)) ||
      voices.find((v) => v.lang.toLowerCase() === prefix) ||
      null
    );
  }

  /**
   * Hybrid TTS Strategy:
   * 1. For fixed instructions, play pre-generated offline-cached MP3 first.
   * 2. Only fall back to browser speechSynthesis if the selected language voice is actually supported.
   * 3. Always display caption text as a clear fallback when audio playback is blocked or unsupported.
   */
  async speakPrompt(key: VoicePromptKey, lang: LanguageCode): Promise<void> {
    this.stop();
    const caption = getVoicePromptText(lang, key);
    this.status.activeCaption = caption;
    this.status.dynamicTtsSupported = this.isSpeechSynthesisSupported(lang);

    if (this.status.isMuted || !caption) {
      this.status.playbackMode = 'text_fallback';
      this.notify();
      return;
    }

    const audioUrl = `/audio/${lang}/${key}.mp3`;
    try {
      const audio = new Audio(audioUrl);
      this.audioEl = audio;
      this.status.isSpeaking = true;
      this.status.playbackMode = 'audio_file';
      this.notify();

      audio.onended = () => {
        if (this.audioEl === audio) {
          this.status.isSpeaking = false;
          this.status.playbackMode = 'idle';
          this.audioEl = null;
          this.notify();
        }
      };
      audio.onerror = () => {
        if (this.audioEl === audio) {
          this.audioEl = null;
          void this.speakDynamic(caption, lang);
        }
      };

      await audio.play();
    } catch {
      // Autoplay blocked or file missing: try speechSynthesis only if supported, else keep visible caption
      this.audioEl = null;
      await this.speakDynamic(caption, lang);
    }
  }

  async speakDynamic(text: string, lang: LanguageCode): Promise<void> {
    this.stop();
    this.status.activeCaption = text;
    const supported = this.isSpeechSynthesisSupported(lang);
    this.status.dynamicTtsSupported = supported;

    if (this.status.isMuted || !text) {
      this.status.playbackMode = 'text_fallback';
      this.notify();
      return;
    }

    if (!supported) {
      // Clear fallback: never pretend browser TTS supports an unsupported Indic voice
      this.status.isSpeaking = false;
      this.status.playbackMode = 'text_fallback';
      this.notify();
      return;
    }

    try {
      const utterance = new SpeechSynthesisUtterance(text);
      const opt = LANGUAGE_OPTIONS.find((l) => l.code === lang);
      utterance.lang = opt?.bcp47 || 'en-IN';
      const voice = this.findMatchingVoice(lang);
      if (voice) utterance.voice = voice;
      utterance.rate = 0.94;

      utterance.onstart = () => {
        this.status.isSpeaking = true;
        this.status.playbackMode = 'speech_synthesis';
        this.notify();
      };
      utterance.onend = () => {
        this.status.isSpeaking = false;
        this.status.playbackMode = 'idle';
        this.notify();
      };
      utterance.onerror = () => {
        this.status.isSpeaking = false;
        this.status.playbackMode = 'text_fallback';
        this.notify();
      };

      window.speechSynthesis.speak(utterance);
    } catch {
      this.status.isSpeaking = false;
      this.status.playbackMode = 'text_fallback';
      this.notify();
    }
  }

  /**
   * Speaks a dynamic localized summary (photo status + price + quantity + Proceed/Withdraw):
   * 1. Tries backend neural TTS stream when online (works on all Android devices without local Indic voice packs).
   * 2. Falls back to device speechSynthesis if supported, or offline static prompt MP3 while showing caption.
   */
  async speakSummary(
    text: string,
    lang: LanguageCode,
    fallbackKey: VoicePromptKey = 'add_review_action_prompt'
  ): Promise<void> {
    this.stop();
    this.status.activeCaption = text;
    this.status.dynamicTtsSupported = this.isSpeechSynthesisSupported(lang);

    if (this.status.isMuted || !text) {
      this.status.playbackMode = 'text_fallback';
      this.notify();
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        const res = await fetch('/api/v1/voice/speak-summary', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language: lang, text }),
        });
        if (res.ok) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          this.audioEl = audio;
          this.status.isSpeaking = true;
          this.status.playbackMode = 'audio_file';
          this.notify();
          audio.onended = () => {
            URL.revokeObjectURL(url);
            if (this.audioEl === audio) {
              this.status.isSpeaking = false;
              this.status.playbackMode = 'idle';
              this.audioEl = null;
              this.notify();
            }
          };
          audio.onerror = () => {
            URL.revokeObjectURL(url);
            if (this.audioEl === audio) {
              this.audioEl = null;
              void this.speakPrompt(fallbackKey, lang);
            }
          };
          await audio.play();
          return;
        }
      } catch {
        // Fall through to local speechSynthesis / offline MP3
      }
    }

    if (this.status.dynamicTtsSupported) {
      await this.speakDynamic(text, lang);
    } else {
      await this.speakPrompt(fallbackKey, lang);
      this.status.activeCaption = text;
      this.notify();
    }
  }
}

export const voiceEngine = new VoiceGuidanceEngine();
