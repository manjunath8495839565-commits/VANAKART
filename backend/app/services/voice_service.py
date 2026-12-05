import base64
import json
import logging
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Optional

from groq import Groq

from app.core.config import get_settings

logger = logging.getLogger("vanakart.voice")

SUPPORTED_LANGUAGES = {"en", "kn", "hi", "ml", "te"}
LANGUAGE_NAMES = {
    "en": "English",
    "kn": "Kannada",
    "hi": "Hindi",
    "ml": "Malayalam",
    "te": "Telugu",
}
LANGUAGE_PROMPTS = {
    "en": "Handmade tribal craft product description with price in rupees and quantity.",
    "kn": "ಇದು ಕೈಯಿಂದ ಮಾಡಿದ ಕರಕುಶಲ ವಸ್ತು. ಇದರ ಬೆಲೆ ರೂಪಾಯಿಗಳಲ್ಲಿ ಮತ್ತು ಲಭ್ಯವಿರುವ ಸಂಖ್ಯೆ.",
    "hi": "यह हाथ से बना हस्तशिल्प उत्पाद है। इसकी कीमत रुपये में और उपलब्ध संख्या।",
    "ml": "ഇത് കൈകൊണ്ട് നിർമ്മിച്ച കരകൗശല ഉൽപ്പന്നമാണ്. വില രൂപയിൽ, ലഭ്യമായ എണ്ണം.",
    "te": "ఇది చేతితో తయారు చేసిన హస్తకళా వస్తువు. దీని ధర రూపాయలలో మరియు లభ్యత సంఖ్య.",
}

ALLOWED_CATEGORIES = [
    "Bamboo & Cane",
    "Handloom & Textiles",
    "Pottery & Terracotta",
    "Woodcraft",
    "Tribal Jewellery",
    "Forest Produce & Honey",
    "Painting & Folk Art",
    "Metal Craft",
    "Other Handcrafted",
]

VISION_MODEL = "qwen/qwen3.8-27b"


@dataclass
class VoiceExtractionResult:
    source_language: str
    original_transcript: str
    english_translation: str
    title_en: Optional[str] = None
    category: Optional[str] = None
    material: Optional[str] = None
    price_inr: Optional[float] = None
    quantity: Optional[int] = None
    unit: str = "piece"
    description_en: Optional[str] = None
    maker_story_en: Optional[str] = None
    uncertain_fields: List[str] = field(default_factory=list)


def sniff_audio_extension(raw_bytes: bytes) -> str:
    if not raw_bytes or len(raw_bytes) < 12:
        raise ValueError("Recording is empty or too short. Please record again.")

    if raw_bytes[:4] == b"\x1a\x45\xdf\xa3":
        return ".webm"
    if raw_bytes[:4] == b"OggS":
        return ".ogg"
    if raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WAVE":
        return ".wav"
    if raw_bytes[:4] == b"fLaC":
        return ".flac"
    if raw_bytes[4:8] == b"ftyp":
        return ".m4a"
    if raw_bytes[:3] == b"ID3" or (raw_bytes[0] == 0xFF and (raw_bytes[1] & 0xE0) == 0xE0):
        return ".mp3"

    raise ValueError("Unsupported or invalid audio recording format.")


def _get_groq_client() -> Groq:
    settings = get_settings()
    api_key = settings.groq_api_key.strip()
    if not api_key:
        raise RuntimeError("GROQ_API_KEY_MISSING")
    return Groq(api_key=api_key)


def _extract_fields_from_transcript(
    client: Groq,
    model_name: str,
    source_language: str,
    transcript: str,
    image_path: Optional[Path] = None,
) -> VoiceExtractionResult:
    lang_label = LANGUAGE_NAMES[source_language]
    system_prompt = (
        "You assist rural and tribal artisans in listing handmade products on VanaKart.\n"
        f"The artisan spoke in {lang_label} ({source_language}). "
        "You may also be given the product photo they captured.\n"
        "Convert the spoken transcript (and visible product details from the photo if provided) "
        "into a clean buyer-ready JSON object with EXACT keys:\n"
        "- english_translation: accurate English translation of what the artisan said.\n"
        "- title_en: concise buyer-friendly English product title (3-8 words), or null if unclear.\n"
        f"- category: one of {ALLOWED_CATEGORIES}, or null if unclear.\n"
        "- material: material mentioned by the artisan OR clearly visible (e.g. 'Bamboo', 'Terracotta clay'), else null.\n"
        "- price_inr: numeric price in INR ONLY if explicitly stated in the spoken transcript, else null.\n"
        "- quantity: integer available quantity ONLY if explicitly stated in the spoken transcript, else null.\n"
        "- unit: one of ['piece', 'kg', 'g', 'litre', 'bundle', 'set'] (default 'piece').\n"
        "- description_en: rich, faithful 2-3 sentence English buyer description combining what the artisan spoke and what is visibly handcrafted in the photo.\n"
        "- maker_story_en: artisan/origin story ONLY if explicitly spoken, else null.\n"
        "- uncertain_fields: array of field names where audio was ambiguous or missing.\n\n"
        "CRITICAL RULES:\n"
        "1. NEVER invent, guess, or fabricate price_inr, quantity, origin/village, or maker_story_en.\n"
        "2. If price or quantity is not clearly stated in the spoken words, return null and include it in uncertain_fields.\n"
        "3. Output valid JSON only."
    )

    user_text = f"Spoken Transcript ({source_language}): {transcript}"
    use_vision = image_path is not None and image_path.is_file() and image_path.stat().st_size <= 4 * 1024 * 1024

    raw_content = "{}"
    if use_vision:
        try:
            b64_img = base64.b64encode(image_path.read_bytes()).decode("ascii")
            completion = client.chat.completions.create(
                model=VISION_MODEL,
                temperature=0.1,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": system_prompt},
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": user_text},
                            {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64_img}"}},
                        ],
                    },
                ],
            )
            raw_content = completion.choices[0].message.content or "{}"
        except Exception as exc:
            logger.warning("Vision extraction fallback to text LLM: %s", type(exc).__name__)
            use_vision = False

    if not use_vision:
        completion = client.chat.completions.create(
            model=model_name,
            temperature=0.1,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_text},
            ],
        )
        raw_content = completion.choices[0].message.content or "{}"

    data = json.loads(raw_content)

    price_val: Optional[float] = None
    if data.get("price_inr") is not None:
        try:
            p = float(data["price_inr"])
            if p > 0:
                price_val = round(p, 2)
        except (TypeError, ValueError):
            price_val = None

    qty_val: Optional[int] = None
    if data.get("quantity") is not None:
        try:
            q = int(data["quantity"])
            if q > 0:
                qty_val = q
        except (TypeError, ValueError):
            qty_val = None

    unit_val = str(data.get("unit") or "piece").lower()
    if unit_val not in {"piece", "kg", "g", "litre", "bundle", "set"}:
        unit_val = "piece"

    cat_val = data.get("category")
    if cat_val and cat_val not in ALLOWED_CATEGORIES:
        cat_val = "Other Handcrafted"

    uncertain = data.get("uncertain_fields")
    if not isinstance(uncertain, list):
        uncertain = []
    uncertain_clean = [str(x) for x in uncertain]
    if price_val is None and "price_inr" not in uncertain_clean:
        uncertain_clean.append("price_inr")
    if qty_val is None and "quantity" not in uncertain_clean:
        uncertain_clean.append("quantity")

    return VoiceExtractionResult(
        source_language=source_language,
        original_transcript=transcript,
        english_translation=str(data.get("english_translation") or transcript).strip(),
        title_en=str(data["title_en"]).strip() if data.get("title_en") else None,
        category=cat_val,
        material=str(data["material"]).strip() if data.get("material") else None,
        price_inr=price_val,
        quantity=qty_val,
        unit=unit_val,
        description_en=str(data["description_en"]).strip() if data.get("description_en") else None,
        maker_story_en=str(data["maker_story_en"]).strip() if data.get("maker_story_en") else None,
        uncertain_fields=uncertain_clean,
    )


def transcribe_and_extract(
    raw_bytes: bytes,
    source_language: str,
    image_path: Optional[Path] = None,
) -> VoiceExtractionResult:
    if source_language not in SUPPORTED_LANGUAGES:
        raise ValueError(f"Unsupported language '{source_language}'. Supported: en, kn, hi, ml, te.")

    settings = get_settings()
    if len(raw_bytes) > settings.max_audio_bytes:
        raise ValueError("Voice recording is too large. Please keep recordings under 15 seconds.")

    ext = sniff_audio_extension(raw_bytes)
    tmp_dir = settings.storage_path / "tmp_audio"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    tmp_path = tmp_dir / f"{uuid.uuid4()}{ext}"

    client = _get_groq_client()
    try:
        tmp_path.write_bytes(raw_bytes)
        with tmp_path.open("rb") as audio_file:
            transcription = client.audio.transcriptions.create(
                file=(tmp_path.name, audio_file),
                model=settings.groq_whisper_model,
                language=source_language,
                prompt=LANGUAGE_PROMPTS.get(source_language, ""),
                response_format="verbose_json",
                temperature=0.0,
            )
    finally:
        tmp_path.unlink(missing_ok=True)

    transcript_text = (getattr(transcription, "text", None) or "").strip()
    if not transcript_text:
        raise ValueError("Could not hear speech clearly. Please speak closer to the microphone and try again.")

    segments = getattr(transcription, "segments", None) or []
    if segments:
        avg_no_speech = sum(float(s.get("no_speech_prob", 0.0)) for s in segments if isinstance(s, dict)) / len(segments)
        if avg_no_speech > 0.88 and len(transcript_text) < 25:
            raise ValueError("Audio was mostly silent or unclear. Please record again.")

    return _extract_fields_from_transcript(
        client=client,
        model_name=settings.groq_llm_model,
        source_language=source_language,
        transcript=transcript_text,
        image_path=image_path,
    )
