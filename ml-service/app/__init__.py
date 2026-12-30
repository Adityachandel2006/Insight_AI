"""
InsightAI Python Flask ML Microservice Application Factory.

Loads trained ML artifacts once during startup, enforces request-size limits,
provides centralized consistent JSON error handling, and logs API traffic
metadata without exposing sensitive review content or credentials.
"""
from datetime import datetime, timezone
import logging
import os
import time
import uuid
from typing import Any, Dict, Optional

from dotenv import load_dotenv
from flask import Flask, g, jsonify, request
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

from .nlp_engine import SentimentIntelligenceEngine

load_dotenv()

SERVICE_NAME = "insightai-ml-service"
SERVICE_VERSION = os.getenv("ML_SERVICE_VERSION", "2.0.0")


def _configure_logging() -> logging.Logger:
    logger = logging.getLogger("insightai.ml")
    if not logger.handlers:
        handler = logging.StreamHandler()
        formatter = logging.Formatter(
            "%(asctime)s [%(levelname)s] %(name)s - %(message)s"
        )
        handler.setFormatter(formatter)
        logger.addHandler(handler)
    level_name = os.getenv("LOG_LEVEL", "INFO").upper()
    logger.setLevel(getattr(logging, level_name, logging.INFO))
    logger.propagate = True
    return logger


def _error_response(message: str, status_code: int, code: str):
    return (
        jsonify({
            "success": False,
            "error": message,
            "code": code,
            "requestId": getattr(g, "request_id", None),
        }),
        status_code,
    )


def create_app(
    test_config: Optional[Dict[str, Any]] = None,
    ml_engine: Optional[SentimentIntelligenceEngine] = None,
) -> Flask:
    app = Flask(__name__)
    CORS(app)
    logger = _configure_logging()

    max_bytes = int(os.getenv("MAX_REQUEST_BYTES", str(2 * 1024 * 1024)))
    app.config["MAX_CONTENT_LENGTH"] = max_bytes
    ml_secret = os.getenv("ML_SERVICE_SECRET", "dev-insightai-internal-secret-change-me")
    env_mode = (os.getenv("APP_ENV") or os.getenv("FLASK_ENV") or "development").lower()
    if env_mode == "production" and (
        not ml_secret or ml_secret == "dev-insightai-internal-secret-change-me"
    ):
        raise RuntimeError("ML_SERVICE_SECRET must be set to a strong secret in production.")
    app.config["ML_SERVICE_SECRET"] = ml_secret
    app.config["SERVICE_VERSION"] = SERVICE_VERSION

    if test_config:
        app.config.update(test_config)

    # Load trained sentiment, ABSA, and emotion artifacts strictly ONCE at startup
    startup_t0 = time.perf_counter()
    engine = ml_engine if ml_engine is not None else SentimentIntelligenceEngine()
    load_ms = round((time.perf_counter() - startup_t0) * 1000, 1)

    app.extensions["ml_engine"] = engine
    app.extensions["loaded_at_utc"] = datetime.now(timezone.utc).isoformat()
    app.extensions["startup_load_ms"] = load_ms
    logger.info(
        "Startup complete: models loaded once (selected_sentiment=%s, selected_emotion=%s, load_ms=%.1f)",
        engine.selected_model,
        engine.emotion_detector.benchmark_results.get("selected_ml_approach", "supervised_ml"),
        load_ms,
    )

    @app.before_request
    def _track_request_start():
        g.request_id = uuid.uuid4().hex[:12]
        g.start_time = time.perf_counter()
        g.log_meta = {}

    @app.after_request
    def _log_request_audit(response):
        elapsed_ms = round((time.perf_counter() - getattr(g, "start_time", time.perf_counter())) * 1000, 2)
        meta = getattr(g, "log_meta", {})
        meta_str = " ".join(f"{k}={v}" for k, v in meta.items())
        # Deliberately excludes request/response payloads, review text, and secret headers
        logger.info(
            "request_id=%s method=%s path=%s status=%s duration_ms=%.2f bytes=%s%s",
            getattr(g, "request_id", "-"),
            request.method,
            request.path,
            response.status_code,
            elapsed_ms,
            request.content_length or 0,
            f" {meta_str}" if meta_str else "",
        )
        return response

    @app.errorhandler(400)
    def handle_bad_request(err):
        msg = err.description if isinstance(err, HTTPException) and err.description else "Malformed JSON or invalid request."
        return _error_response(msg, 400, "BAD_REQUEST")

    @app.errorhandler(404)
    def handle_not_found(_err):
        return _error_response("Requested endpoint does not exist.", 404, "NOT_FOUND")

    @app.errorhandler(405)
    def handle_method_not_allowed(_err):
        return _error_response("HTTP method not allowed for this endpoint.", 405, "METHOD_NOT_ALLOWED")

    @app.errorhandler(413)
    def handle_payload_too_large(_err):
        limit_mb = round(app.config["MAX_CONTENT_LENGTH"] / (1024 * 1024), 2)
        return _error_response(
            f"Request payload exceeds maximum limit ({app.config['MAX_CONTENT_LENGTH']} bytes / {limit_mb} MB).",
            413,
            "PAYLOAD_TOO_LARGE",
        )

    @app.errorhandler(415)
    def handle_unsupported_media(_err):
        return _error_response("Content-Type must be application/json.", 415, "UNSUPPORTED_MEDIA_TYPE")

    @app.errorhandler(Exception)
    def handle_unexpected_error(err):
        if isinstance(err, HTTPException):
            return _error_response(err.description or err.name, err.code or 500, "HTTP_ERROR")
        logger.error(
            "Unhandled error request_id=%s path=%s error_type=%s",
            getattr(g, "request_id", "-"),
            request.path,
            type(err).__name__,
        )
        return _error_response(
            "An internal prediction error occurred while processing the request.",
            500,
            "INTERNAL_SERVER_ERROR",
        )

    from .routes import bp
    app.register_blueprint(bp)

    return app
