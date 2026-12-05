from app.db import database as db_mod
from app.db.models import Artisan


def test_health_endpoint_does_not_leak_secrets(client):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert "gsk_" not in res.text
    assert "groq_api_key" not in body


def test_register_login_lockout_and_recovery(client):
    # Weak PIN rejected
    weak = client.post(
        "/api/v1/auth/register",
        json={"display_name": "Lakshmi", "preferred_language": "kn", "pin": "1234"},
    )
    assert weak.status_code == 400
    assert weak.json()["code"] == "WEAK_PIN"

    # Valid registration
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "display_name": "Lakshmi Devi",
            "preferred_language": "kn",
            "pin": "4829",
            "community_tribe": "Soliga",
            "village": "BR Hills",
        },
    )
    assert reg.status_code == 201
    data = reg.json()
    artisan_code = data["artisan"]["artisan_code"]
    recovery_code = data["recovery_code"]
    assert len(artisan_code) == 6 and artisan_code.isdigit()
    assert "pin_hash" not in reg.text
    assert "4829" not in reg.text

    # Verify PIN is Argon2id hashed in SQLite
    db = db_mod.SessionLocal()
    try:
        row = db.query(Artisan).filter(Artisan.artisan_code == artisan_code).first()
        assert row is not None
        assert row.pin_hash.startswith("$argon2")
        assert row.pin_hash != "4829"
    finally:
        db.close()

    # Logout and test unknown artisan returns uniform 401
    client.post("/api/v1/auth/logout")
    unknown = client.post("/api/v1/auth/login", json={"artisan_code": "999999", "pin": "4829"})
    assert unknown.status_code == 401

    # 5 wrong PIN attempts trigger 423 account lock
    for i in range(4):
        bad = client.post("/api/v1/auth/login", json={"artisan_code": artisan_code, "pin": "7770"})
        assert bad.status_code == 401
        assert bad.json()["attempts_remaining"] == 4 - i

    locked = client.post("/api/v1/auth/login", json={"artisan_code": artisan_code, "pin": "7770"})
    assert locked.status_code == 423
    assert locked.json()["code"] == "ACCOUNT_LOCKED"

    # Even right PIN fails while locked
    while_locked = client.post("/api/v1/auth/login", json={"artisan_code": artisan_code, "pin": "4829"})
    assert while_locked.status_code == 423

    # Recover PIN with recovery code clears lockout and updates PIN
    rec = client.post(
        "/api/v1/auth/recover-pin",
        json={"artisan_code": artisan_code, "recovery_code": recovery_code, "new_pin": "7391"},
    )
    assert rec.status_code == 200
    assert rec.json()["new_recovery_code"] != recovery_code

    # Login with new PIN works
    ok = client.post("/api/v1/auth/login", json={"artisan_code": artisan_code, "pin": "7391"})
    assert ok.status_code == 200
    assert ok.json()["artisan"]["artisan_code"] == artisan_code


def test_profile_pii_encryption_and_csrf_origin_check(client):
    reg = client.post(
        "/api/v1/auth/register",
        json={"display_name": "Raju", "preferred_language": "te", "pin": "5917"},
    )
    assert reg.status_code == 201

    # Reject disallowed Origin header on mutation
    csrf = client.patch(
        "/api/v1/artisans/me/profile",
        json={"village": "Araku"},
        headers={"Origin": "https://evil.example.com"},
    )
    assert csrf.status_code == 403

    upd = client.patch(
        "/api/v1/artisans/me/profile",
        json={
            "community_tribe": "Konda",
            "village": "Araku Valley",
            "whatsapp_number": "9876543210",
            "upi_id": "raju.craft@oksbi",
        },
    )
    assert upd.status_code == 200
    assert upd.json()["whatsapp_number"] == "9876543210"
    assert upd.json()["upi_id"] == "raju.craft@oksbi"

    # Verify encrypted at rest in DB
    db = db_mod.SessionLocal()
    try:
        row = db.query(Artisan).first()
        assert row.whatsapp_encrypted != "9876543210"
        assert row.upi_encrypted != "raju.craft@oksbi"
    finally:
        db.close()
