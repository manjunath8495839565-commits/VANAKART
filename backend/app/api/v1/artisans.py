from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session as DBSession

from app.api.deps import get_current_artisan
from app.core.crypto import decrypt_pii, encrypt_pii
from app.db.database import get_db
from app.db.models import Artisan
from app.schemas.auth import ArtisanProfileResponse, UpdateProfileRequest

router = APIRouter(prefix="/artisans", tags=["Artisan Profile"])


def _to_profile(artisan: Artisan) -> ArtisanProfileResponse:
    return ArtisanProfileResponse(
        artisan_id=artisan.id,
        user_id=artisan.user_id,
        artisan_code=artisan.artisan_code,
        display_name=artisan.user.display_name,
        preferred_language=artisan.user.preferred_language,  # type: ignore[arg-type]
        community_tribe=artisan.community_tribe,
        village=artisan.village,
        whatsapp_number=decrypt_pii(artisan.whatsapp_encrypted),
        upi_id=decrypt_pii(artisan.upi_encrypted),
        created_at=artisan.created_at,
    )


@router.get("/me/profile", response_model=ArtisanProfileResponse)
def get_my_profile(artisan: Artisan = Depends(get_current_artisan)):
    return _to_profile(artisan)


@router.patch("/me/profile", response_model=ArtisanProfileResponse)
def update_my_profile(
    payload: UpdateProfileRequest,
    artisan: Artisan = Depends(get_current_artisan),
    db: DBSession = Depends(get_db),
):
    fields = payload.model_fields_set
    if "display_name" in fields and payload.display_name is not None:
        artisan.user.display_name = payload.display_name.strip()
    if "preferred_language" in fields and payload.preferred_language is not None:
        artisan.user.preferred_language = payload.preferred_language
    if "community_tribe" in fields:
        artisan.community_tribe = payload.community_tribe.strip() if payload.community_tribe else None
    if "village" in fields:
        artisan.village = payload.village.strip() if payload.village else None
    if "whatsapp_number" in fields:
        artisan.whatsapp_encrypted = encrypt_pii(payload.whatsapp_number)
    if "upi_id" in fields:
        artisan.upi_encrypted = encrypt_pii(payload.upi_id)

    db.commit()
    db.refresh(artisan)
    return _to_profile(artisan)
