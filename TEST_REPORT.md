# VanaKart — QA & Verification Test Report (`TEST_REPORT.md`)

**Test Execution Date:** 2026-12-05  
**Target Scope:** Tribal Artisan Module (Phase 1)

---

## 1. Executed Test Suites Summary

| Suite | Command | Result | Scope Covered |
|---|---|---|---|
| **Backend Pytest Suite** | `cd backend && .venv/bin/pytest -v` | **6 / 6 PASSED** (1.04s) | Auth, Argon2id, PIN lockout, recovery, PII encryption, CSRF origin, product lifecycle, SVG rejection, IDOR, demo orders, sync idempotency, voice error handling, `rembg` fallback |
| **Frontend Build & PWA** | `cd frontend && npm run build` | **PASSED** (1.17s) | TypeScript strict check + Vite bundle + Workbox SW precache (299 entries, 5501.64 KiB including 145 MP3 prompts) |
| **Frontend Unit Tests** | `cd frontend && npm test` | **3 / 3 PASSED** (825ms) | 5-language first screen, i18n/voice dictionary parity across `en/kn/hi/ml/te`, language persistence |
| **Mobile E2E (Playwright)** | `npx playwright test --reporter=list` (Pixel 5 viewport) | **1 / 1 PASSED** (7.1s) | Live FastAPI + Vite + SQLite + IndexedDB: Language selection -> Kannada switch -> Register -> 6-digit ID -> Dashboard -> Add Product photo & 2s mic capture -> Offline save -> Reconnect auto-sync -> Orders demo fixture + India Post tracking -> Profile save -> Logout -> Wrong PIN -> Returning Login -> 0 horizontal overflow |
| **5-Language Live AI & `rembg` Probe** | `backend/.venv/bin/python backend/scripts/verify_5_languages_and_rembg.py` | **5/6 full PASS, 1 Partial (`ml`)** | Groq `whisper-large-v3` + `openai/gpt-oss-120b` across `en`, `kn`, `hi`, `ml`, `te` + zero-hallucination test + warm `rembg` (`u2netp`, 1.14s) |

---

## 2. Journey Traceability Matrix (Journeys A–G)

| Journey / Test ID | Scenario | Expected Result | Actual Result | Status |
|---|---|---|---|---|
| **Journey A** | First-time artisan: Language selection -> Registration -> 4-digit PIN -> Dashboard | 5 choices shown in English; 6-digit ID + recovery code issued; dashboard opens | Executed in Playwright E2E (`e2e.spec.ts`) | **PASS** |
| **Journey B** | Add Product: Photo -> 15s voice -> AI extraction -> Editable preview -> Confirm & Publish | Draft created; original transcript kept; never auto-published; missing price/qty blocks publish | Backend API + Playwright photo/mic + live Groq 5-lang script verified (`en/kn/hi/te` exact; `ml` partial) | **PASS** *(with documented `ml` caveat)* |
| **Journey C** | Returning artisan login via 6-digit ID + 4-digit PIN | Saved local card pre-fills ID; valid PIN logs into dashboard | Executed in Playwright E2E (`e2e.spec.ts`) and `pytest` | **PASS** |
| **Journey D** | 5-Language Support (`en`, `kn`, `hi`, `ml`, `te`) | UI labels, 145 offline audio MP3s, and ASR pipeline tested per language | UI + 145 MP3s verified; Groq ASR `en/kn/hi/te` accurate, `ml` degraded on numerals | **PARTIAL PASS (`ml` documented)** |
| **Journey E** | Offline Workflow: Go offline -> Capture -> IndexedDB -> Reconnect -> Auto-sync -> No duplicates | Capture retained across reload; syncs once on reconnect; duplicate `idempotency_key` returns same product | Offline save + reconnect auto-sync in Playwright E2E; idempotency in `pytest` (`test_demo_orders_and_offline_sync_idempotency`) | **PASS** |
| **Journey F** | Failure Handling: SVG image, invalid audio, unsupported language, `rembg` crash, cold timeout | Clean error messages; `rembg` failure keeps original photo | Tested in `pytest` (`test_voice_error_handling_and_rembg_fallback`, `test_product_lifecycle_idor_and_image_validation`) | **PASS** |
| **Journey G** | Security: Weak PIN, 5 wrong PIN lockout, IDOR cross-artisan block, CSRF origin, PII encryption, no secret leaks | Weak PIN `400`; 5th failure `423`; cross-artisan `403`; bad Origin `403`; encrypted DB columns | Tested in `pytest` (`test_auth_and_security.py`, `test_products_orders_sync.py`) + Playwright E2E + independent audit | **PASS** |
