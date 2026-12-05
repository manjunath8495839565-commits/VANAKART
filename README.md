# VanaKart — Voice-First Storefront for Tribal Entrepreneurs

**Current Release:** Phase 1 — Tribal Artisan Module  
**Languages Supported:** English (`en`), Kannada (`kn`), Hindi (`hi`), Malayalam (`ml`), Telugu (`te`)

## Project Structure
- `backend/`: Python 3.13 + FastAPI + SQLite + Alembic + Groq Whisper/LLM + `rembg` (`u2netp`)
- `frontend/`: React + TypeScript + Vite PWA + IndexedDB Offline Queue + Hybrid 5-Language Voice Engine
- Documentation: `PROJECT_STATUS.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `API_DOCUMENTATION.md`, `VOICE_LANGUAGE_TEST_REPORT.md`, `SECURITY_REPORT.md`, `TEST_REPORT.md`

## Setup & Local Development

### 1. Backend
```bash
cp .env.example .env   # Fill GROQ_API_KEY, APP_SECRET_KEY, PII_ENCRYPTION_KEY
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --reload --port 8010
```

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5175` on mobile or desktop browser.

## Running Tests
- **Backend tests:** `cd backend && .venv/bin/pytest -v`
- **Frontend unit tests:** `cd frontend && npm test`
- **Frontend build + PWA:** `cd frontend && npm run build`
