# VanaKart — Project Status (`PROJECT_STATUS.md`)

**Date:** 2026-12-05  
**Current Phase:** Phase 1 — Tribal Artisan Module **COMPLETE & VERIFIED**

## Status Breakdown

### Completed
- **Foundation:** Git repo, `.gitignore`, `.env.example`, backend FastAPI + SQLite + Alembic migrations (`10` future-compatible tables), centralized logging with secret redaction, global exception handlers, React + TypeScript + Vite PWA shell.
- **5-Language Localization & Reusable Hybrid Voice Engine:**
  - Language selection screen in English (`English — ENG`, `Kannada — ಕನ್ನಡ`, `Hindi — हिन्दी`, `Malayalam — മലയാളം`, `Telugu — తెలుగు`).
  - `145` pre-generated localized MP3 guidance clips (`frontend/public/audio/{en,kn,hi,ml,te}/*.mp3`) precached in Workbox Service Worker for offline use, plus guarded `window.speechSynthesis` fallback for dynamic text.
- **4-Digit PIN Authentication:**
  - Unique 6-digit Artisan ID + QR Artisan Card generation/scanning + 4-digit numeric keypad + Argon2id PIN hashing (`pwdlib[argon2]`) + DB lockout (5 failures -> 15 min) + 8-char recovery code flow + `HttpOnly` cookie sessions.
- **Artisan Dashboard & Full Artisan Workflows:**
  - Large icon tiles with spoken explanations (`Add Product`, `My Products`, `Orders`, `My Profile`, `Saved Offline`, `Change Language`, `Help / Voice`, `Logout`).
  - **Add Product:** Camera/gallery capture + compression + EXIF strip + `rembg` (`u2netp`) background cleanup (with graceful fallback), 15s voice recording, Groq `whisper-large-v3` + `openai/gpt-oss-120b` extraction (zero hallucination), editable preview with numeric keypad for price/quantity, explicit **Confirm & Publish**.
  - **My Products:** List, edit, replace photo, publish draft, mark sold out, remove with confirmation, strict ownership check.
  - **Orders Foundation:** Clearly labelled `DEMO TEST FIXTURE` seeding, confirm/cancel, masked buyer details until confirmed, India Post tracking & shipping date.
  - **Profile:** Name, tribe, village, encrypted WhatsApp & UPI ID, preferred language.
  - **Offline Queue:** IndexedDB capture store (`Pending Sync`, `Syncing`, `Synced`, `Sync Failed`), auto-sync on reconnect, manual retry, UUID `idempotency_key` deduplication.
- **Documentation & Verification:** `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `API_DOCUMENTATION.md`, `VOICE_LANGUAGE_TEST_REPORT.md`, `SECURITY_REPORT.md`, `TEST_REPORT.md`, `README.md`.

### Partially Completed / Known Limitations
- **Native-Language Translation Review:** Kannada, Hindi, Malayalam, and Telugu UI strings & voice prompts are marked `DRAFT_NEEDS_NATIVE_REVIEW` until reviewed by native speakers.
- **Malayalam (`ml`) Whisper Numeral Accuracy:** Groq `whisper-large-v3` with native-script prompt outputs Malayalam script but can misread Malayalam number words (documented in `VOICE_LANGUAGE_TEST_REPORT.md`). Mitigated by mandatory editable preview + numeric keypad; production upgrade to Sarvam AI / Bhashini ASR recommended for Malayalam.

### Deferred (Out of Scope for Phase 1)
- Buyer Storefront / Checkout UI (Release 2 — `buyers`, `orders`, `payments`, `shipments` tables and `GET /api/v1/public/products` already ready).
- SHG Coordinator UI (Release 3 — `artisans.coordinator_user_id` FK already ready).

### Action Required From User
- Rotate/revoke the Groq API key previously shared in chat and update `GROQ_API_KEY` in your local `.env`.
- Arrange native-speaker review for `kn`, `hi`, `ml`, `te` text in `frontend/src/i18n/translations.json`.
