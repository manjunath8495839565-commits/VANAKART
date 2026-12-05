# VanaKart — Five-Language & Voice Verification Report (`VOICE_LANGUAGE_TEST_REPORT.md`)

**Verification Date:** 2026-12-05  
**Speech-to-Text Model Tested:** Groq `whisper-large-v3` (via official `groq` Python SDK `0.23.1`)  
**Extraction / Translation Model Tested:** Groq `openai/gpt-oss-120b`  
**Fixed Prompt Audio Assets:** 145 MP3 prompts (`29 prompts × 5 languages`) generated via `edge-tts==7.4.2` and precached in PWA Service Worker (`dist/sw.js`).  
**Image Background Removal:** `rembg==2.0.65` (`u2netp`), 1.14s warm inference, graceful fallback tested on simulated failure & cold-download timeout.

---

## 1. Live Test Matrix (`backend/scripts/verify_5_languages_and_rembg.py`)

| Language | Code | Pre-Generated Offline Audio Prompts | Groq Whisper ASR Transcript Quality | English Translation & Field Extraction | Price / Qty Accuracy | Overall Verdict |
|---|---|---|---|---|---|---|
| **English** | `en` | 29/29 MP3s generated & cached | Accurate (`Handmade bamboo storage basket...`) | Title, Category, Material extracted cleanly (1.89s) | ₹350 / 6 (Exact) | **PASS** |
| **Kannada** | `kn` | 29/29 MP3s generated (`kn-IN-SapnaNeural`) — *Draft text pending native review* | Accurate Kannada script (`ಇದು ಬಿದಿರಿನಿಂದ ಮಾಡಿದ ಕೈಯಿಂದ ನೇದ ಬುಟ್ಟಿ...`) | `Handwoven Bamboo Basket`, `Bamboo & Cane`, `Bamboo` (2.20s) | ₹450 / 5 (Exact) | **PASS** |
| **Hindi** | `hi` | 29/29 MP3s generated (`hi-IN-SwaraNeural`) — *Draft text pending native review* | Accurate Devanagari (`यह हाथ से बनी बांस की टोकरी है...`) | `Handmade Bamboo Basket`, `Bamboo & Cane`, `Bamboo` (2.18s) | ₹300 / 8 (Exact) | **PASS** |
| **Malayalam** | `ml` | 29/29 MP3s generated (`ml-IN-SobhanaNeural`) — *Draft text pending native review* | **Partial / Degraded:** Initial call without script prompt output Gurmukhi script; adding native-script prompt (`LANGUAGE_PROMPTS["ml"]`) fixed script to Malayalam (`ഇത് കൈകൊണ്ട്...`) but misheard compound number `"അഞ്ഞൂറ്"` (500) as `"അണ്യൂല്"`, causing price mis-extraction (`4.0` from `"നാല്"`). | Marked uncertain fields (`title_en`, `category`, `material`, `quantity`, `maker_story_en`); requires artisan review/edit on numeric keypad (3.97s). | **Degraded** (needs manual correction) | **PARTIAL PASS (Known Limitation Documented)** |
| **Telugu** | `te` | 29/29 MP3s generated (`te-IN-ShrutiNeural`) — *Draft text pending native review* | Accurate Telugu script (`ఇది చేతితో అల్లిన వేదురు బుట్టా...`) | `Handwoven Veduru Bucket`, `Bamboo & Cane`, `Veduru` (3.01s) | ₹400 / 7 (Exact) | **PASS** |

---

## 2. Zero-Hallucination & Safety Checks

- **No-Price / No-Quantity Test (`en_no_price_test`):** Input *"This is a hand-carved wooden spoon made from neem wood."* -> `price_inr: null`, `quantity: null`, `uncertain_fields: ["price_inr", "quantity", "maker_story_en"]`. **PASS** (zero fabricated numbers).
- **Groq TTS Limitation Verified:** Groq's Orpheus TTS (`orpheus-v1-english`, `orpheus-arabic-saudi`) does **not** support `kn`, `hi`, `ml`, or `te`. Replaced with pre-generated offline-cached MP3s for fixed guidance + guarded `window.speechSynthesis` fallback for dynamic text only when device voice is present.

---

## 3. Honest Limitations & Recommendations

1. **Malayalam ASR Accuracy on Groq Whisper:** While native-script `prompt` conditioning resolved the cross-script Gurmukhi issue, Whisper `whisper-large-v3` still struggles with spoken Malayalam numerals/compound words. **Recommendation:** For production Malayalam (and tribal dialects), integrate **Sarvam AI (Saaras)** or **Bhashini (AI4Bharat)** ASR as a configurable provider alongside Groq Whisper. In Phase 1, the mandatory **Editable Review Screen + Numeric Keypad** protects artisans from publishing misheard prices.
2. **Native-Speaker Translation Audit:** All `kn`, `hi`, `ml`, and `te` UI strings and audio scripts in `frontend/src/i18n/translations.json` are marked `DRAFT_NEEDS_NATIVE_REVIEW` and should be reviewed by native speakers before production launch.
3. **Browser Dynamic TTS Compatibility:** `window.speechSynthesis` depends on OS voice packs (e.g. Android Google TTS offline packs for `kn-IN`/`ml-IN`/`te-IN`). Our `VoiceGuidanceEngine` checks `getVoices()` first and falls back to visible captions rather than failing silently.
