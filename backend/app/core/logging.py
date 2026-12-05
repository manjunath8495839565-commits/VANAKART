import logging
import re
from contextvars import ContextVar

request_id_ctx: ContextVar[str] = ContextVar("request_id", default="-")

_SECRET_PATTERNS = [
    re.compile(r"gsk_[A-Za-z0-9_-]{10,}"),
    re.compile(r'("(?:pin|pin_hash|recovery_code|token|groq_api_key)"\s*:\s*")([^"]*)(")', re.IGNORECASE),
    re.compile(r"(Bearer\s+)[A-Za-z0-9._-]+", re.IGNORECASE),
]


class RedactingFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = request_id_ctx.get("-")
        msg = record.getMessage()
        for pat in _SECRET_PATTERNS:
            if pat.pattern.startswith("("):
                msg = pat.sub(r"\1[REDACTED]\3" if pat.groups >= 3 else r"\1[REDACTED]", msg)
            else:
                msg = pat.sub("[REDACTED_SECRET]", msg)
        record.msg = msg
        record.args = ()
        return True


def configure_logging() -> None:
    handler = logging.StreamHandler()
    handler.addFilter(RedactingFilter())
    formatter = logging.Formatter(
        "%(asctime)s | %(levelname)s | req=%(request_id)s | %(name)s | %(message)s"
    )
    handler.setFormatter(formatter)

    root = logging.getLogger()
    root.handlers.clear()
    root.addHandler(handler)
    root.setLevel(logging.INFO)
