import hashlib
import secrets
from typing import Optional

from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

# Tuned Argon2id for 4-digit PIN hashing without login-endpoint DoS on constrained servers
_password_hash = PasswordHash(
    (
        Argon2Hasher(
            time_cost=2,
            memory_cost=32768,  # 32 MiB
            parallelism=1,
        ),
    )
)

# Pre-computed dummy hash for constant-time rejection when artisan_code does not exist
_DUMMY_PIN_HASH = _password_hash.hash("0000")

WEAK_PINS = {
    "0000", "1111", "2222", "3333", "4444",
    "5555", "6666", "7777", "8888", "9999",
    "1234", "4321", "0123", "9876",
}


def hash_secret(secret_value: str) -> str:
    return _password_hash.hash(secret_value)


def verify_secret(secret_value: str, hashed_value: Optional[str]) -> bool:
    if not hashed_value:
        _password_hash.verify(secret_value, _DUMMY_PIN_HASH)
        return False
    try:
        return _password_hash.verify(secret_value, hashed_value)
    except Exception:
        return False


def dummy_verify(secret_value: str = "0000") -> None:
    try:
        _password_hash.verify(secret_value, _DUMMY_PIN_HASH)
    except Exception:
        pass


def generate_session_token() -> str:
    return secrets.token_urlsafe(32)


def hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_recovery_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    part1 = "".join(secrets.choice(alphabet) for _ in range(4))
    part2 = "".join(secrets.choice(alphabet) for _ in range(4))
    return f"{part1}-{part2}"
