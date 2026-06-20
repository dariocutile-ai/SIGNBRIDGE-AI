import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path


def configure_professional_logging(log_dir: str | Path, level: int = logging.INFO) -> dict[str, logging.Logger]:
    """Configure separated rotating logs without removing existing handlers."""

    log_path = Path(log_dir)
    log_path.mkdir(parents=True, exist_ok=True)
    formatter = logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")

    def build_logger(name: str, filename: str) -> logging.Logger:
        logger = logging.getLogger(name)
        logger.setLevel(level)
        expected = str((log_path / filename).resolve())
        has_handler = any(
            isinstance(handler, RotatingFileHandler) and getattr(handler, "baseFilename", "") == expected
            for handler in logger.handlers
        )
        if not has_handler:
            handler = RotatingFileHandler(log_path / filename, maxBytes=1_000_000, backupCount=5, encoding="utf-8")
            handler.setFormatter(formatter)
            logger.addHandler(handler)
        return logger

    return {
        "ai": build_logger("signbridge.ai", "ai.log"),
        "errors": build_logger("signbridge.errors", "errors.log"),
        "performance": build_logger("signbridge.performance", "performance.log"),
        "websockets": build_logger("signbridge.websockets", "websockets.log"),
    }

