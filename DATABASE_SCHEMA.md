# VanaKart — Database Schema (`DATABASE_SCHEMA.md`)

**Engine:** SQLite (development/prototype, `PRAGMA foreign_keys=ON`, `PRAGMA journal_mode=WAL`)  
**Migrations:** Alembic (`backend/alembic/versions/910ba75652c3_initial_schema.py`)

## Entity Relationship Overview

```text
users (1) ──── (0..1) artisans (1) ──── (0..*) products (1) ──── (0..*) product_images
  │                      │                   │
  │ (future buyer/coord) │                   ├── (0..*) sync_queue
  ▼                      ▼                   ▼
buyers               sessions             orders (1) ──── (0..1) payments
                                             │
                                             └──── (0..1) shipments
```

## Tables

1. **`users`**: `id` (UUID PK), `role` (`artisan|buyer|coordinator|admin`), `display_name`, `preferred_language` (`en|kn|hi|ml|te`), `is_active`, `created_at`, `updated_at`.
2. **`artisans`**: `id` (UUID PK), `user_id` (FK -> `users.id`, unique), `artisan_code` (6-digit unique indexed), `pin_hash` (Argon2id), `recovery_code_hash` (Argon2id), `failed_pin_attempts`, `locked_until`, `community_tribe`, `village`, `whatsapp_encrypted` (Fernet), `upi_encrypted` (Fernet), `coordinator_user_id` (nullable FK -> `users.id` for future SHG module), `created_at`, `updated_at`.
3. **`sessions`**: `id` (UUID PK), `artisan_id` (FK -> `artisans.id`), `token_hash` (SHA-256 unique), `expires_at`, `revoked_at`, `created_at`.
4. **`products`**: `id` (UUID PK), `artisan_id` (FK -> `artisans.id`), `idempotency_key` (unique nullable), `status` (`draft|published|sold_out|removed`), `title_en`, `category`, `material`, `price_inr` (`Numeric(10,2) >= 0`), `quantity` (`Integer >= 0`), `unit`, `description_en`, `maker_story_en`, `source_language`, `original_transcript`, `ai_uncertain_fields_json`, `published_at`, `created_at`, `updated_at`.
5. **`product_images`**: `id` (UUID PK), `product_id` (FK -> `products.id`), `original_path`, `cleaned_path`, `bg_removal_status`, `bg_removal_note`, `use_cleaned_as_primary`, `is_primary`, `mime_type`, `byte_size`, `created_at`.
6. **`sync_queue`**: `id` (UUID PK), `artisan_id` (FK -> `artisans.id`), `client_idempotency_key` (unique), `payload_type`, `status` (`pending_sync|syncing|synced|failed`), `error_message`, `attempts`, `resulting_product_id` (FK -> `products.id`), `created_at`, `updated_at`.
7. **`buyers`**: Schema-ready table for Release 2 (`id`, `user_id`, `full_name`, `phone_encrypted`, `default_address_encrypted`, `created_at`).
8. **`orders`**: `id` (UUID PK), `order_number` (unique), `product_id` (FK -> `products.id`), `artisan_id` (FK -> `artisans.id`), `buyer_id` (nullable FK -> `buyers.id`), `quantity`, `unit_price_inr`, `total_inr`, `status` (`pending_confirmation|confirmed|shipped|delivered|cancelled`), `delivery_contact_encrypted`, `is_demo_fixture` (`bool`), `cancellation_reason`, `created_at`, `updated_at`.
9. **`payments`**: `id` (UUID PK), `order_id` (FK -> `orders.id`, unique), `method`, `status`, `amount_inr`, `upi_reference`, `is_demo_fixture`, `updated_at`.
10. **`shipments`**: `id` (UUID PK), `order_id` (FK -> `orders.id`, unique), `carrier` (default `India Post`), `tracking_number`, `shipped_date`, `status`, `updated_at`.
