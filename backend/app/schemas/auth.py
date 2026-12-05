import re
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

LanguageCode = Literal["en", "kn", "hi", "ml", "te"]


class RegisterRequest(BaseModel):
    display_name: str = Field(min_length=1, max_length=120)
    preferred_language: LanguageCode = "en"
    pin: str = Field(pattern=r"^\d{4}$")
    community_tribe: Optional[str] = Field(default=None, max_length=120)
    village: Optional[str] = Field(default=None, max_length=120)

    @field_validator("display_name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Name cannot be blank")
        return cleaned


class LoginRequest(BaseModel):
    artisan_code: str = Field(pattern=r"^\d{6}$")
    pin: str = Field(pattern=r"^\d{4}$")


class RecoverPinRequest(BaseModel):
    artisan_code: str = Field(pattern=r"^\d{6}$")
    recovery_code: str = Field(min_length=6, max_length=16)
    new_pin: str = Field(pattern=r"^\d{4}$")

    @field_validator("recovery_code")
    @classmethod
    def normalize_recovery(cls, v: str) -> str:
        return v.strip().upper()


class ArtisanSummary(BaseModel):
    artisan_id: str
    user_id: str
    artisan_code: str
    display_name: str
    preferred_language: LanguageCode
    community_tribe: Optional[str] = None
    village: Optional[str] = None
    created_at: datetime


class RegisterResponse(BaseModel):
    artisan: ArtisanSummary
    recovery_code: str
    message: str


class AuthResponse(BaseModel):
    artisan: ArtisanSummary
    message: str


class ArtisanProfileResponse(ArtisanSummary):
    whatsapp_number: Optional[str] = None
    upi_id: Optional[str] = None


class UpdateProfileRequest(BaseModel):
    display_name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    preferred_language: Optional[LanguageCode] = None
    community_tribe: Optional[str] = Field(default=None, max_length=120)
    village: Optional[str] = Field(default=None, max_length=120)
    whatsapp_number: Optional[str] = Field(default=None, max_length=20)
    upi_id: Optional[str] = Field(default=None, max_length=120)

    @field_validator("whatsapp_number")
    @classmethod
    def validate_whatsapp(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v.strip() == "":
            return None
        digits = re.sub(r"[\s\-+]", "", v.strip())
        if digits.startswith("91") and len(digits) == 12:
            digits = digits[2:]
        if not re.fullmatch(r"[6-9]\d{9}", digits):
            raise ValueError("Enter a valid 10-digit Indian WhatsApp number")
        return digits

    @field_validator("upi_id")
    @classmethod
    def validate_upi(cls, v: Optional[str]) -> Optional[str]:
        if v is None or v.strip() == "":
            return None
        val = v.strip().lower()
        if not re.fullmatch(r"^[a-z0-9.\-_]{2,100}@[a-z0-9]{2,64}$", val):
            raise ValueError("Enter a valid UPI ID (example: name@bank)")
        return val
