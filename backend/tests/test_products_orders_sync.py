from unittest.mock import patch

from tests.conftest import make_test_jpeg_bytes


def _register_and_get_cookie_client(app_client, name: str, lang: str, pin: str):
    res = app_client.post(
        "/api/v1/auth/register",
        json={"display_name": name, "preferred_language": lang, "pin": pin},
    )
    assert res.status_code == 201
    return res.json()["artisan"]


def test_product_lifecycle_idor_and_image_validation(client):
    _register_and_get_cookie_client(client, "Artisan One", "hi", "6428")

    # Create draft without price/qty
    draft = client.post(
        "/api/v1/products",
        json={"title_en": "Bamboo Basket", "category": "Bamboo & Cane", "source_language": "hi"},
    )
    assert draft.status_code == 201
    pid = draft.json()["id"]
    assert "price_inr" in draft.json()["missing_fields"]
    assert "quantity" in draft.json()["missing_fields"]

    # Cannot publish without explicit price & quantity
    pub_fail = client.post(f"/api/v1/products/{pid}/publish")
    assert pub_fail.status_code == 400
    assert pub_fail.json()["code"] == "MISSING_PRICE"

    # Reject SVG upload (XSS protection)
    svg_res = client.post(
        f"/api/v1/products/{pid}/image",
        files={"image": ("evil.svg", b"<svg onload=alert(1)></svg>", "image/svg+xml")},
    )
    assert svg_res.status_code == 400

    # Valid JPEG upload works
    img_res = client.post(
        f"/api/v1/products/{pid}/image",
        files={"image": ("basket.jpg", make_test_jpeg_bytes(), "image/jpeg")},
    )
    assert img_res.status_code == 200
    assert len(img_res.json()["images"]) == 1
    img_url = img_res.json()["images"][0]["original_url"]
    assert client.get(img_url).status_code == 200

    # Update missing price/qty and publish
    upd = client.patch(f"/api/v1/products/{pid}", json={"price_inr": 350, "quantity": 4})
    assert upd.status_code == 200
    pub = client.post(f"/api/v1/products/{pid}/publish")
    assert pub.status_code == 200
    assert pub.json()["status"] == "published"

    # Public catalog exposes product without PII
    catalog = client.get("/api/v1/public/products")
    assert catalog.status_code == 200
    assert len(catalog.json()) == 1
    assert "whatsapp" not in catalog.text.lower()
    assert "upi" not in catalog.text.lower()

    # Mark sold out removes from available public catalog
    sold = client.post(f"/api/v1/products/{pid}/sold-out")
    assert sold.status_code == 200
    assert sold.json()["status"] == "sold_out"
    assert sold.json()["quantity"] == 0
    assert len(client.get("/api/v1/public/products").json()) == 0

    # Second artisan cannot edit/delete first artisan's product (IDOR)
    client.post("/api/v1/auth/logout")
    _register_and_get_cookie_client(client, "Artisan Two", "ml", "7539")
    idor_patch = client.patch(f"/api/v1/products/{pid}", json={"price_inr": 1})
    assert idor_patch.status_code == 403
    idor_del = client.delete(f"/api/v1/products/{pid}")
    assert idor_del.status_code == 403


def test_demo_orders_and_offline_sync_idempotency(client):
    _register_and_get_cookie_client(client, "Artisan Orders", "te", "8642")

    # Seed clearly labelled demo order fixtures
    seed = client.post("/api/v1/orders/demo-seed")
    assert seed.status_code == 200
    orders = seed.json()
    assert len(orders) == 2
    assert all(o["is_demo_fixture"] is True for o in orders)

    pending = next(o for o in orders if o["status"] == "pending_confirmation")
    # Delivery address hidden until confirmed
    assert pending["delivery_address"] is None

    conf = client.post(f"/api/v1/orders/{pending['id']}/confirm")
    assert conf.status_code == 200
    assert conf.json()["status"] == "confirmed"
    assert conf.json()["delivery_address"] is not None

    ship = client.patch(
        f"/api/v1/orders/{pending['id']}/shipment",
        json={"carrier": "India Post", "tracking_number": "EK123456789IN", "shipped_date": "2026-12-05"},
    )
    assert ship.status_code == 200
    assert ship.json()["status"] == "shipped"
    assert ship.json()["shipment"]["tracking_number"] == "EK123456789IN"

    # Offline sync idempotency: two retries with same idempotency_key create only ONE product
    idem = "offline-cap-001-uuid"
    s1 = client.post(
        "/api/v1/sync/capture",
        data={"idempotency_key": idem, "source_language": "te", "title_en": "Clay Pot", "price_inr": "200", "quantity": "3"},
        files={"image": ("pot.jpg", make_test_jpeg_bytes(), "image/jpeg")},
    )
    assert s1.status_code == 200
    s2 = client.post(
        "/api/v1/sync/capture",
        data={"idempotency_key": idem, "source_language": "te", "title_en": "Clay Pot", "price_inr": "200", "quantity": "3"},
    )
    assert s2.status_code == 200
    assert s1.json()["id"] == s2.json()["id"]


def test_voice_error_handling_and_rembg_fallback(client, monkeypatch):
    _register_and_get_cookie_client(client, "Artisan Fallback", "kn", "3951")
    draft = client.post("/api/v1/products", json={"source_language": "kn"})
    pid = draft.json()["id"]

    # Unsupported language rejected
    bad_lang = client.post(
        f"/api/v1/products/{pid}/voice-draft",
        data={"source_language": "fr"},
        files={"audio": ("clip.webm", b"\x1a\x45\xdf\xa3" + b"\x00" * 32, "audio/webm")},
    )
    assert bad_lang.status_code == 400
    assert bad_lang.json()["code"] == "UNSUPPORTED_LANGUAGE"

    # Invalid audio magic bytes rejected cleanly
    bad_audio = client.post(
        f"/api/v1/products/{pid}/voice-draft",
        data={"source_language": "kn"},
        files={"audio": ("not_audio.webm", b"NOT_VALID_AUDIO_BYTES_AT_ALL", "audio/webm")},
    )
    assert bad_audio.status_code == 400
    assert bad_audio.json()["code"] == "VOICE_PROCESSING_FAILED"

    # rembg failure falls back safely to original image
    monkeypatch.setenv("REMBG_ENABLED", "true")
    from app.core.config import get_settings
    get_settings.cache_clear()
    with patch("app.services.image_service._run_rembg_sync", side_effect=RuntimeError("rembg simulated crash")):
        res = client.post(
            f"/api/v1/products/{pid}/image",
            files={"image": ("craft.jpg", make_test_jpeg_bytes(), "image/jpeg")},
        )
    assert res.status_code == 200
    img = res.json()["images"][0]
    assert img["bg_removal_status"] == "failed"
    assert img["cleaned_url"] is None
    assert img["original_url"].startswith("/api/v1/media/files/originals/")

    # Unsupported language on speak-summary rejected
    tts_bad = client.post("/api/v1/voice/speak-summary", json={"language": "fr", "text": "Bonjour"})
    assert tts_bad.status_code == 400

    # Publishing without explicit title defaults cleanly to Handcrafted Tribal Product
    draft2 = client.post("/api/v1/products", json={"source_language": "kn", "price_inr": 250, "quantity": 2})
    pub2 = client.post(f"/api/v1/products/{draft2.json()['id']}/publish")
    assert pub2.status_code == 200
    assert pub2.json()["title_en"] == "Handcrafted Tribal Product"
