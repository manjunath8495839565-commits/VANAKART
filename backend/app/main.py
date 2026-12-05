from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import artisans, auth, media, orders, products, sync
from app.core.config import get_settings
from app.core.exceptions import install_exception_handlers
from app.core.logging import configure_logging

configure_logging()
logger = logging.getLogger("vanakart.app")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    for sub in ("originals", "cleaned", "tmp_audio"):
        (settings.storage_path / sub).mkdir(parents=True, exist_ok=True)
    logger.info("VanaKart backend started (env=%s)", settings.app_env)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="VanaKart Artisan API",
        version="0.1.0",
        description="Voice-first storefront backend for tribal entrepreneurs (Tribal Artisan Module).",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "X-Requested-With", "X-Request-ID"],
    )

    install_exception_handlers(app)

    @app.get("/api/v1/health", tags=["Health"])
    def health_check():
        return {
            "status": "ok",
            "service": "vanakart-artisan-api",
            "groq_configured": bool(settings.groq_api_key.strip()),
            "rembg_enabled": settings.rembg_enabled,
            "rembg_model": settings.rembg_model,
        }

    app.include_router(auth.router, prefix="/api/v1")
    app.include_router(artisans.router, prefix="/api/v1")
    app.include_router(products.router, prefix="/api/v1")
    app.include_router(products.public_router, prefix="/api/v1")
    app.include_router(orders.router, prefix="/api/v1")
    app.include_router(media.router, prefix="/api/v1")
    app.include_router(sync.router, prefix="/api/v1")

    return app


app = create_app()
