import asyncio
import io
import json
import sys
import time
from pathlib import Path

import edge_tts
from PIL import Image, ImageDraw

BACKEND_ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_ROOT.parent
sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import get_settings
from app.services.image_service import process_and_save_product_image
from app.services.voice_service import transcribe_and_extract

VOICES = {
    "en": "en-IN-NeerjaNeural",
    "kn": "kn-IN-SapnaNeural",
    "hi": "hi-IN-SwaraNeural",
    "ml": "ml-IN-SobhanaNeural",
    "te": "te-IN-ShrutiNeural",
}

SAMPLES = {
    "en": "This is a handmade bamboo storage basket woven by our village women group. Price is 350 rupees and we have 6 pieces available.",
    "kn": "ಇದು ಬಿದಿರಿನಿಂದ ಮಾಡಿದ ಕೈಯಿಂದ ನೇಯ್ದ ಬುಟ್ಟಿ. ಇದರ ಬೆಲೆ 450 ರೂಪಾಯಿ ಮತ್ತು 5 ಬುಟ್ಟಿಗಳು ಲಭ್ಯವಿವೆ.",
    "hi": "यह हाथ से बनी बांस की टोकरी है। इसकी कीमत 300 रुपये है और हमारे पास 8 पीस उपलब्ध हैं।",
    "ml": "ഇത് കൈകൊണ്ട് നെയ്ത മുളകൊണ്ടുള്ള കുട്ടയാണ്. വില 500 രൂപ, 4 എണ്ണം ലഭ്യമാണ്.",
    "te": "ఇది చేతితో అల్లిన వెదురు బుట్ట. దీని ధర 400 రూపాయలు, 7 బుట్టలు అందుబాటులో ఉన్నాయి.",
}

NO_PRICE_SAMPLE_EN = "This is a hand-carved wooden spoon made from neem wood."


async def main() -> None:
    settings = get_settings()
    print(f"Groq Whisper model: {settings.groq_whisper_model}")
    print(f"Groq LLM model: {settings.groq_llm_model}")
    print(f"rembg model: {settings.rembg_model}")

    # 1. Verify rembg u2netp on synthetic product image
    img = Image.new("RGB", (400, 400), (190, 175, 150))
    draw = ImageDraw.Draw(img)
    draw.ellipse((110, 90, 290, 310), fill=(120, 72, 32))
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    t0 = time.perf_counter()
    img_res = await process_and_save_product_image(buf.getvalue())
    t_img = time.perf_counter() - t0
    print(f"[REMBG] status={img_res.bg_removal_status} time={t_img:.2f}s cleaned={img_res.cleaned_rel_path}")

    # 2. Verify 5-language Groq Whisper + Groq LLM extraction
    results = []
    for lang, text in SAMPLES.items():
        tmp_mp3 = settings.storage_path / "tmp_audio" / f"verify_{lang}.mp3"
        tmp_mp3.parent.mkdir(parents=True, exist_ok=True)
        await edge_tts.Communicate(text=text, voice=VOICES[lang]).save(str(tmp_mp3))
        raw_audio = tmp_mp3.read_bytes()
        tmp_mp3.unlink(missing_ok=True)

        t_start = time.perf_counter()
        try:
            out = transcribe_and_extract(raw_audio, lang)
            dt = time.perf_counter() - t_start
            results.append(
                {
                    "lang": lang,
                    "status": "PASS",
                    "latency_s": round(dt, 2),
                    "transcript": out.original_transcript,
                    "title_en": out.title_en,
                    "category": out.category,
                    "material": out.material,
                    "price_inr": out.price_inr,
                    "quantity": out.quantity,
                    "uncertain_fields": out.uncertain_fields,
                }
            )
        except Exception as exc:
            dt = time.perf_counter() - t_start
            results.append({"lang": lang, "status": "FAIL", "latency_s": round(dt, 2), "error": str(exc)})

    # 3. Verify zero-hallucination when price/quantity are NOT spoken
    tmp_no_price = settings.storage_path / "tmp_audio" / "verify_no_price.mp3"
    await edge_tts.Communicate(text=NO_PRICE_SAMPLE_EN, voice=VOICES["en"]).save(str(tmp_no_price))
    no_price_bytes = tmp_no_price.read_bytes()
    tmp_no_price.unlink(missing_ok=True)
    np_out = transcribe_and_extract(no_price_bytes, "en")
    results.append(
        {
            "lang": "en_no_price_test",
            "status": "PASS" if (np_out.price_inr is None and np_out.quantity is None) else "FAIL",
            "price_inr": np_out.price_inr,
            "quantity": np_out.quantity,
            "uncertain_fields": np_out.uncertain_fields,
        }
    )

    print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    asyncio.run(main())
