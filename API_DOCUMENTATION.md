# VanaKart — API Documentation (`API_DOCUMENTATION.md`)

Base path: `/api/v1`  
Authentication: `HttpOnly`, `SameSite=Lax` cookie (`vanakart_session`) + CSRF `Origin` validation on mutating requests.

## Health
- `GET /api/v1/health` — Returns service health and non-secret feature flags (`groq_configured`, `rembg_enabled`, `rembg_model`).

## Authentication (`/api/v1/auth`)
- `POST /api/v1/auth/register` — Registers a new artisan, assigns unique 6-digit `artisan_code`, hashes 4-digit `pin` (Argon2id), returns one-time `recovery_code`, and sets session cookie. Rejects weak PINs (`0000`, `1234`, etc.).
- `POST /api/v1/auth/login` — Authenticates `(artisan_code, pin)`. Enforces IP rate limit, dummy hash verification on unknown IDs, and DB lockout after 5 failed attempts (15 minutes).
- `POST /api/v1/auth/recover-pin` — Resets PIN using `(artisan_code, recovery_code, new_pin)`, rotates recovery code, and revokes old sessions.
- `POST /api/v1/auth/logout` — Revokes active session in DB and clears cookie.
- `GET /api/v1/auth/me` — Returns current authenticated artisan summary.

## Artisan Profile (`/api/v1/artisans`)
- `GET /api/v1/artisans/me/profile` — Returns decrypted profile for logged-in artisan (includes `whatsapp_number`, `upi_id`).
- `PATCH /api/v1/artisans/me/profile` — Updates name, preferred language (`en|kn|hi|ml|te`), community/tribe, village, WhatsApp number (10-digit Indian validation), and UPI ID (`local@bank` validation).

## Products & Media (`/api/v1/products`, `/api/v1/media`)
- `GET /api/v1/products` — Lists logged-in artisan's products (`draft`, `published`, `sold_out`, optionally `removed`).
- `POST /api/v1/products` — Creates a draft product (supports `idempotency_key`).
- `GET /api/v1/products/{product_id}` — Fetches single owned product (`403` on cross-artisan access).
- `PATCH /api/v1/products/{product_id}` — Updates editable draft/published fields and photo preference (`use_cleaned_as_primary`).
- `POST /api/v1/products/{product_id}/image` — Validates JPEG/PNG/WebP (`<= 5 MB`, rejects SVG/bombs), strips EXIF/GPS, preserves original, attempts `rembg` (`u2netp`) with fallback.
- `POST /api/v1/products/{product_id}/voice-draft` — Validates audio (`<= 2 MB`, magic-byte check), runs Groq Whisper ASR (`en|kn|hi|ml|te`) + LLM English translation & field extraction without inventing missing price/quantity/material/story. Deletes temp audio in `finally`.
- `POST /api/v1/products/{product_id}/publish` — Explicit confirmation step; validates title, `price_inr > 0`, `quantity >= 1`.
- `POST /api/v1/products/{product_id}/sold-out` — Sets status to `sold_out` and quantity to `0`.
- `DELETE /api/v1/products/{product_id}` — Soft-deletes product (`status = removed`).
- `GET /api/v1/media/files/{folder}/{filename}` — Serves `originals` / `cleaned` images with `X-Content-Type-Options: nosniff`.

## Public Storefront Read API (`/api/v1/public`)
- `GET /api/v1/public/products` — Non-PII public feed of `published` products with `quantity > 0`.

## Orders Foundation (`/api/v1/orders`)
- `GET /api/v1/orders` — Lists orders for logged-in artisan (buyer contact/address masked until order is `confirmed`).
- `POST /api/v1/orders/demo-seed` — Seeds clearly flagged (`is_demo_fixture=true`) sample orders for testing.
- `POST /api/v1/orders/{order_id}/confirm` — Confirms pending order and reveals fulfillment details.
- `POST /api/v1/orders/{order_id}/cancel` — Cancels order with optional reason.
- `PATCH /api/v1/orders/{order_id}/shipment` — Updates carrier (`India Post`), tracking number, and shipped date.

## Offline Synchronization (`/api/v1/sync`)
- `GET /api/v1/sync/queue` — Lists server sync records for the logged-in artisan.
- `POST /api/v1/sync/capture` — Multipart idempotent sync endpoint; checks `idempotency_key` before creating product to prevent duplicates on retry.
