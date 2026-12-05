# VanaKart — Security Review Report (`SECURITY_REPORT.md`)

**Reviewed By:** Security Reviewer & Final Audit Subagent (`aed289fd-18ea-4af5-92f4-7c9d2c440e02`)  
**Audit Date:** 2026-12-05  
**Overall Verdict:** **PASS**

---

## 1. Authentication & PIN Handling
- **No Plaintext PINs:** 4-digit PINs and 8-character recovery codes are hashed with **Argon2id** (`pwdlib` + `Argon2Hasher`, `memory_cost=32768`, `time_cost=2`, `parallelism=1`).
- **Weak PIN Rejection:** Common sequences/repeats (`0000`, `1111`, `1234`, `4321`, etc.) are rejected during registration and PIN recovery (`WEAK_PIN`).
- **Enumeration Defense:** Unknown/inactive `artisan_code` executes `dummy_verify()` before returning uniform `401`.
- **Brute-Force Protection:** Database-persisted `failed_pin_attempts` and `locked_until` lock the account for 15 minutes after 5 consecutive failures (`423 ACCOUNT_LOCKED`), reinforced by per-IP sliding-window rate limiting (`15 req / 60s`).
- **Session & CSRF Security:** High-entropy session tokens (`secrets.token_urlsafe(32)`) stored SHA-256 hashed in `sessions` table, delivered via `HttpOnly`, `SameSite=Lax` cookie (`vanakart_session`), with `Origin`/`Referer` validation (`verify_csrf_origin`) on state-changing routes.

## 2. API Keys, Secrets & PII Protection
- **Backend-Only `GROQ_API_KEY`:** Held exclusively in local gitignored `.env` (`chmod 600`); `.env.example` contains placeholders only; zero secrets in frontend source or logs.
- **Log Redaction:** `RedactingFilter` in `backend/app/core/logging.py` masks `gsk_*` tokens, PINs, recovery codes, and Bearer headers.
- **PII Encryption at Rest:** Artisan WhatsApp numbers, UPI IDs, and order delivery contact payloads are encrypted at rest in SQLite via Fernet (`backend/app/core/crypto.py`).
- **Action Required by Owner:** Because the initial `gsk_...` Groq API key was pasted into chat at project kickoff, **rotate/revoke that key in the Groq Console** and update `.env` locally before any production use.

## 3. Upload Validation, Media Serving & IDOR
- **Image Validation:** Chunked size limit (`<= 5 MB`), explicit SVG/XML rejection, Pillow `probe.verify()` + `MAX_IMAGE_PIXELS = 25_000_000`, and JPEG re-encoding stripping all EXIF/GPS metadata.
- **Audio Validation:** Chunked size limit (`<= 2 MB`), container magic-byte sniffing (`webm`, `ogg`, `wav`, `flac`, `m4a`, `mp3`), and guaranteed temp-file deletion inside `finally`.
- **Path-Traversal Guard:** `/api/v1/media/files/{folder}/{filename}` restricts folders to `originals` / `cleaned`, rejects `..`, verifies resolved path prefix, and sends `X-Content-Type-Options: nosniff`.
- **IDOR Prevention:** Products, media uploads, voice-drafts, sync items, and orders enforce `resource.artisan_id == artisan.id` (`403 FORBIDDEN`). Buyer delivery info is masked until an order is confirmed (`confirmed` / `shipped` / `delivered`).

## 4. Production Hardening Checklist (For Non-Local Deployment)
- Set `APP_ENV=production`, `COOKIE_SECURE=true`, strong unique `APP_SECRET_KEY` and `PII_ENCRYPTION_KEY`, and exact HTTPS origins in `ALLOWED_ORIGINS`.
