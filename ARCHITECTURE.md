# VanaKart — System Architecture (`ARCHITECTURE.md`)

**Scope:** Release 1 — Tribal Artisan Module (Buyer & SHG Coordinator UIs deferred; database and public read API designed for seamless Release 2/3 integration).

## 1. High-Level Architecture

```text
[Mobile Browser / PWA (React + TypeScript + Vite)]
  ├── Centralized 5-Language i18n (en, kn, hi, ml, te)
  ├── Reusable VoiceGuidanceEngine (Pre-generated MP3s cached in SW + speechSynthesis fallback)
  ├── IndexedDB Offline Store (saved_profiles + capture_queue with idempotencyKey)
  └── REST + Multipart over HTTP/HTTPS (HttpOnly Session Cookie)
           │
           ▼
[FastAPI Backend (Python 3.13 + Uvicorn)]
  ├── Core Security: Argon2id PIN hashing (pwdlib), DB lockout, IP rate limiter, CSRF Origin check, Fernet PII encryption
  ├── API v1 Routers: /auth, /artisans, /products, /public, /orders, /media, /sync
  ├── Image Pipeline: Pillow EXIF/GPS strip + rembg (u2netp singleton, timeout & fallback to original)
  ├── Voice AI Pipeline: Groq SDK (whisper-large-v3 ASR + LLM JSON extraction with zero hallucination)
  └── SQLAlchemy 2.x + Alembic Migrations ──▶ SQLite (WAL + FK ON)
```

## 2. Key Architectural Decisions

1. **6-Digit Numeric Artisan ID + 4-Digit PIN (No Mobile-Number Login):**
   - A 4-digit PIN has only 10,000 combinations and is stored as a salted Argon2id hash. Each artisan receives a unique 6-digit numeric `artisan_code`, a downloadable QR card (`VANAKART:<6-digit>`), and an 8-character recovery code.
   - On returning devices, non-secret local profile cards in IndexedDB let the artisan tap their card and enter only their 4-digit PIN.

2. **Hybrid 5-Language Voice Engine:**
   - Groq TTS (`orpheus-v1-english`) does not support Kannada, Hindi, Malayalam, or Telugu.
   - Fixed UI prompts (29 prompts × 5 languages = 145 MP3 files) are pre-generated via `edge-tts` at build time and precached by Workbox (`vite-plugin-pwa`) for offline playback.
   - Dynamic readbacks use `window.speechSynthesis` only when the browser exposes a matching voice for the selected language; otherwise the UI falls back cleanly to visible captions without claiming unsupported TTS works.

3. **Local Background Removal (`rembg` `u2netp`) with Safe Fallback:**
   - Uses `u2netp` (~4.7 MB, Apache 2.0) via a serialized singleton (`asyncio.Semaphore(1)`) and 25s timeout.
   - Always preserves `originals/<uuid>.jpg` (with EXIF/GPS stripped); if `rembg` fails or times out, `cleaned_path` stays `null` and the workflow continues uninterrupted.

4. **Offline-First Honesty & Idempotency:**
   - Camera captures, 15s voice recordings, and voice guidance work offline via IndexedDB + Service Worker.
   - AI transcription, translation, and `rembg` require connectivity; offline captures carry a client-generated UUIDv4 `idempotency_key` so auto-sync and manual retries never create duplicate listings.
