"""
Flask API Blueprint for InsightAI ML Microservice.

Primary Microservice Endpoints:
  - POST /predict          Single customer review -> sentiment, confidence, aspects, emotion
  - POST /predict/batch    List of reviews -> predictions for all reviews
  - GET  /health           Service health & model load status
  - GET  /models           Available model names, versions, and evaluation metrics
  - POST /summarize        Review collection or pre-aggregated evidence -> grounded summary

Also preserves existing internal Express routes (/analyze, /analyze-batch,
/analyze-aspects, /summarize-reviews, /compare-products, /detect-emotion,
/emotions/benchmark, /models/info).
"""
from datetime import datetime, timezone
import hmac
from typing import Any, Dict, List, Optional, Tuple

from flask import Blueprint, current_app, g, jsonify, request

from .absa import is_transformer_available
from .comparator import build_competitor_comparison
from .emotion_detection import is_transformer_emotion_available
from .rag_qa import answer_review_question
from .summarizer import summarize_review_collection

bp = Blueprint("ml", __name__)

MAX_TEXT_LENGTH = 10000
MIN_TEXT_LENGTH = 3
MAX_BATCH_SIZE = 250
ALLOWED_SENTIMENT_MODELS = frozenset({
    "ensemble",
    "best",
    "vivekn_nb",
    "logistic_regression",
    "svm",
    "naive_bayes",
    "complement_nb",
})


def _engine():
    return current_app.extensions["ml_engine"]


def _is_authorized() -> bool:
    expected = current_app.config.get("ML_SERVICE_SECRET")
    if not expected:
        return True
    provided = request.headers.get("X-Internal-API-Key", "")
    return isinstance(provided, str) and hmac.compare_digest(provided, str(expected))


def _error(message: str, status_code: int = 400, code: str = "VALIDATION_ERROR"):
    return (
        jsonify({
            "success": False,
            "error": message,
            "code": code,
            "requestId": getattr(g, "request_id", None),
        }),
        status_code,
    )


def _ok(payload: Dict[str, Any], status_code: int = 200):
    body = {
        "success": True,
        "requestId": getattr(g, "request_id", None),
        **payload,
    }
    return jsonify(body), status_code


def _parse_json_object() -> Tuple[Optional[Dict[str, Any]], Optional[Any]]:
    if not request.data or not request.data.strip():
        return None, _error("Request body cannot be empty; expected a JSON object.", 400, "EMPTY_BODY")
    payload = request.get_json(silent=True)
    if payload is None:
        return None, _error("Invalid JSON syntax in request body.", 400, "INVALID_JSON")
    if not isinstance(payload, dict):
        return None, _error("JSON request body must be an object.", 400, "INVALID_JSON_TYPE")
    return payload, None


def _validate_text(text: Any) -> Optional[Any]:
    if not isinstance(text, str):
        return _error("'text' field must be a string.", 400, "INVALID_TEXT_TYPE")
    stripped = text.strip()
    if not stripped:
        return _error("Review 'text' cannot be empty or whitespace.", 400, "EMPTY_TEXT")
    if len(stripped) < MIN_TEXT_LENGTH:
        return _error(f"Review 'text' must be at least {MIN_TEXT_LENGTH} characters.", 400, "TEXT_TOO_SHORT")
    if len(text) > MAX_TEXT_LENGTH:
        return _error(f"Review 'text' exceeds {MAX_TEXT_LENGTH} character limit.", 400, "TEXT_TOO_LONG")
    return None


def _validate_model_name(model: Any) -> Optional[Any]:
    if not isinstance(model, str) or model not in ALLOWED_SENTIMENT_MODELS:
        return _error(
            f"Unsupported model '{model}'. Allowed values: {sorted(ALLOWED_SENTIMENT_MODELS)}.",
            400,
            "INVALID_MODEL",
        )
    return None


def _format_single_prediction(result: Dict[str, Any]) -> Dict[str, Any]:
    """Attach canonical top-level fields (`sentiment`, `confidence`, `emotion`, `aspects`) alongside existing fields."""
    return {
        **result,
        "sentiment": result["overallSentiment"],
        "confidence": result["confidenceScore"],
        "emotion": result["emotions"],
    }


def _normalize_batch_items(raw_list: List[Any]) -> List[Dict[str, Any]]:
    normalized = []
    for idx, entry in enumerate(raw_list):
        if isinstance(entry, str):
            normalized.append({"rowIndex": idx, "text": entry, "productName": ""})
        elif isinstance(entry, dict):
            normalized.append({
                "rowIndex": entry.get("rowIndex", idx),
                "text": entry.get("text", ""),
                "productName": entry.get("productName", ""),
            })
        else:
            normalized.append({"rowIndex": idx, "text": entry, "productName": ""})
    return normalized


def _build_evidence_from_reviews(raw_reviews: List[Any], model: str = "ensemble") -> Dict[str, Any]:
    items = _normalize_batch_items(raw_reviews)
    batch = _engine().analyze_batch(items=items, model=model)
    success_items = [r["analysis"] for r in batch["results"] if r.get("status") == "success"]
    total = len(success_items)
    if total == 0:
        return {"totalReviews": 0}

    aspect_map: Dict[str, Dict[str, Any]] = {}
    pos_samples = []
    neg_samples = []

    for analysis in success_items:
        sent = analysis["overallSentiment"]
        text = analysis["originalText"]
        if sent == "Positive":
            pos_samples.append({"text": text})
        elif sent == "Negative":
            neg_samples.append({"text": text})

        for asp in analysis.get("aspects", []):
            name = asp["aspect"]
            bucket = aspect_map.setdefault(
                name,
                {"aspect": name, "positive": 0, "negative": 0, "neutral": 0, "total": 0, "posExamples": [], "negExamples": []},
            )
            a_sent = asp["sentiment"].lower()
            if a_sent in ("positive", "negative", "neutral"):
                bucket[a_sent] += 1
            bucket["total"] += 1
            quote = asp.get("supportingText") or asp.get("mention") or text
            example_obj = {"mention": quote, "reviewText": text}
            if asp["sentiment"] == "Positive" and len(bucket["posExamples"]) < 3:
                bucket["posExamples"].append(example_obj)
            elif asp["sentiment"] == "Negative" and len(bucket["negExamples"]) < 3:
                bucket["negExamples"].append(example_obj)

    return {
        "totalReviews": total,
        "sentimentCounts": batch["sentimentCounts"],
        "aspectAggregates": list(aspect_map.values()),
        "positiveSamples": pos_samples,
        "negativeSamples": neg_samples,
    }


@bp.route("/health", methods=["GET"])
def health():
    eng = _engine()
    return _ok({
        "status": "ok",
        "service": "insightai-ml-service",
        "version": current_app.config.get("SERVICE_VERSION", "2.0.0"),
        "modelsLoaded": True,
        "loadedAtUtc": current_app.extensions.get("loaded_at_utc"),
        "selectedModel": eng.selected_model,
        "models": eng.metrics,
        "emotionModel": eng.emotion_detector.benchmark_results.get("selected_ml_approach"),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })


@bp.route("/models", methods=["GET"])
def list_models():
    eng = _engine()
    cfg = eng.model_config or {}
    trained_at = cfg.get("trained_at_utc")
    version_tag = (trained_at or "1.0.0")[:10]
    classes = cfg.get("classes", ["negative", "neutral", "positive"])

    sentiment_models = []
    for name, metric_row in (eng.metrics or {}).items():
        sentiment_models.append({
            "name": name,
            "type": "sentiment_classifier",
            "version": f"3class-{version_tag}",
            "classes": classes,
            "selected": name == eng.selected_model,
            "trainedAtUtc": trained_at,
            "metrics": metric_row,
        })

    emo_bench = eng.emotion_detector.benchmark_results or {}
    emo_selected = emo_bench.get("selected_ml_approach", "supervised_logistic_regression")
    emotion_models = [
        {
            "name": emo_selected,
            "type": "emotion_classifier",
            "version": f"6emotion-{(emo_bench.get('trained_at_utc') or '1.0.0')[:10]}",
            "classes": emo_bench.get("target_emotions", []),
            "selected": True,
            "trainedAtUtc": emo_bench.get("trained_at_utc"),
        },
        {
            "name": "rule_based_emotion",
            "type": "emotion_rule_baseline",
            "version": "1.0.0",
            "classes": emo_bench.get("target_emotions", []),
            "selected": False,
        },
    ]

    return _ok({
        "serviceVersion": current_app.config.get("SERVICE_VERSION", "2.0.0"),
        "selectedSentimentModel": eng.selected_model,
        "sentimentModels": sentiment_models,
        "emotionModels": emotion_models,
        "absaAnalyzer": {
            "name": "clause_isolated_absa",
            "version": "2.0.0",
            "transformerEnabled": is_transformer_available(),
        },
        "transformerEmotionEnabled": is_transformer_emotion_available(),
    })


@bp.route("/models/info", methods=["GET"])
def models_info():
    if not _is_authorized():
        return _error("Unauthorized internal service request", 401, "UNAUTHORIZED")
    eng = _engine()
    return _ok({
        "selectedModel": eng.selected_model,
        "config": eng.model_config,
        "evaluation": eng.evaluation_results,
    })


def _handle_single_prediction():
    if not _is_authorized():
        return _error("Unauthorized internal service request", 401, "UNAUTHORIZED")

    payload, err = _parse_json_object()
    if err is not None:
        return err

    text = payload.get("text")
    text_err = _validate_text(text)
    if text_err is not None:
        return text_err

    model = payload.get("model", "ensemble")
    model_err = _validate_model_name(model)
    if model_err is not None:
        return model_err

    product_name = payload.get("productName", "")
    if product_name is not None and not isinstance(product_name, str):
        return _error("'productName' must be a string when provided.", 400, "INVALID_PRODUCT_NAME")

    g.log_meta = {"text_chars": len(text), "model": model}
    result = _engine().analyze_single(text=text, model=model, product_name=product_name or "")
    return _ok(_format_single_prediction(result))


@bp.route("/predict", methods=["POST"])
def predict_single():
    return _handle_single_prediction()


@bp.route("/analyze", methods=["POST"])
def analyze():
    return _handle_single_prediction()


def _handle_batch_prediction():
    if not _is_authorized():
        return _error("Unauthorized internal service request", 401, "UNAUTHORIZED")

    payload, err = _parse_json_object()
    if err is not None:
        return err

    raw_items = payload.get("reviews") if "reviews" in payload else payload.get("items")
    if not isinstance(raw_items, list) or len(raw_items) == 0:
        return _error("Provide a non-empty 'reviews' (or 'items') list.", 400, "EMPTY_BATCH")
    if len(raw_items) > MAX_BATCH_SIZE:
        return _error(f"Batch size cannot exceed {MAX_BATCH_SIZE} reviews per request.", 400, "BATCH_TOO_LARGE")

    model = payload.get("model", "ensemble")
    model_err = _validate_model_name(model)
    if model_err is not None:
        return model_err

    items = _normalize_batch_items(raw_items)
    g.log_meta = {"item_count": len(items), "model": model}

    batch_output = _engine().analyze_batch(items=items, model=model)
    formatted_results = []
    for row in batch_output["results"]:
        if row.get("status") == "success" and "analysis" in row:
            formatted_results.append({
                **row,
                "analysis": _format_single_prediction(row["analysis"]),
            })
        else:
            formatted_results.append(row)

    batch_output["results"] = formatted_results
    batch_output["predictions"] = formatted_results
    return _ok(batch_output)


@bp.route("/predict/batch", methods=["POST"])
def predict_batch():
    return _handle_batch_prediction()


@bp.route("/analyze-batch", methods=["POST"])
def analyze_batch():
    return _handle_batch_prediction()


@bp.route("/analyze-aspects", methods=["POST"])
def analyze_aspects():
    if not _is_authorized():
        return _error("Unauthorized internal service request", 401, "UNAUTHORIZED")

    payload, err = _parse_json_object()
    if err is not None:
        return err

    text = payload.get("text")
    text_err = _validate_text(text)
    if text_err is not None:
        return text_err

    mode = payload.get("mode", "baseline")
    include_absent = bool(payload.get("includeAbsent", True))
    if mode == "transformer" and not is_transformer_available():
        return _error(
            "Transformer ABSA model is not enabled on this host. Set ENABLE_TRANSFORMER_ABSA=true and install Hugging Face transformers + torch, or use baseline.",
            400,
            "TRANSFORMER_DISABLED",
        )

    g.log_meta = {"text_chars": len(text), "mode": mode}
    return _ok(_engine().analyze_aspects_only(text=text, mode=mode, include_absent=include_absent))


@bp.route("/detect-emotion", methods=["POST"])
def detect_emotion():
    if not _is_authorized():
        return _error("Unauthorized internal service request", 401, "UNAUTHORIZED")

    payload, err = _parse_json_object()
    if err is not None:
        return err

    text = payload.get("text")
    text_err = _validate_text(text)
    if text_err is not None:
        return text_err

    method = payload.get("method", "auto")
    if method not in ("auto", "ml", "rule_based", "transformer"):
        return _error("Unsupported emotion detection method.", 400, "INVALID_METHOD")
    if method == "transformer" and not is_transformer_emotion_available():
        return _error(
            "Pretrained Transformer emotion detector is not enabled on this host. Set ENABLE_TRANSFORMER_EMOTION=true with transformers + torch installed, or use 'auto', 'ml', or 'rule_based'.",
            400,
            "TRANSFORMER_DISABLED",
        )

    g.log_meta = {"text_chars": len(text), "method": method}
    return _ok(_engine().detect_emotion_only(text=text, method=method))


@bp.route("/emotions/benchmark", methods=["GET"])
def emotions_benchmark():
    if not _is_authorized():
        return _error("Unauthorized internal service request", 401, "UNAUTHORIZED")
    return _ok(_engine().emotion_detector.benchmark_results)


def _handle_summarize():
    if not _is_authorized():
        return _error("Unauthorized internal service request", 401, "UNAUTHORIZED")

    payload, err = _parse_json_object()
    if err is not None:
        return err

    if "reviews" in payload:
        raw_reviews = payload["reviews"]
        if not isinstance(raw_reviews, list) or len(raw_reviews) == 0:
            return _error("'reviews' must be a non-empty list of review strings or objects.", 400, "EMPTY_REVIEWS")
        if len(raw_reviews) > MAX_BATCH_SIZE:
            return _error(f"Cannot summarize more than {MAX_BATCH_SIZE} raw reviews per request.", 400, "BATCH_TOO_LARGE")

        model = payload.get("model", "ensemble")
        model_err = _validate_model_name(model)
        if model_err is not None:
            return model_err

        g.log_meta = {"review_count": len(raw_reviews), "source": "raw_reviews"}
        evidence = _build_evidence_from_reviews(raw_reviews, model=model)
        return _ok(summarize_review_collection(evidence))

    if "totalReviews" not in payload:
        return _error(
            "Provide either a 'reviews' collection or aggregated review evidence containing 'totalReviews'.",
            400,
            "INVALID_SUMMARIZE_INPUT",
        )

    try:
        total_reviews = int(payload.get("totalReviews", 0))
    except (TypeError, ValueError):
        return _error("'totalReviews' must be an integer.", 400, "INVALID_TOTAL_REVIEWS")
    if total_reviews < 0:
        return _error("'totalReviews' cannot be negative.", 400, "NEGATIVE_TOTAL_REVIEWS")

    g.log_meta = {"total_reviews": total_reviews, "source": "aggregated_evidence"}
    return _ok(summarize_review_collection(payload))


@bp.route("/summarize", methods=["POST"])
def summarize():
    return _handle_summarize()


@bp.route("/summarize-reviews", methods=["POST"])
def summarize_reviews():
    return _handle_summarize()


@bp.route("/compare-products", methods=["POST"])
def compare_products():
    if not _is_authorized():
        return _error("Unauthorized internal service request", 401, "UNAUTHORIZED")

    payload, err = _parse_json_object()
    if err is not None:
        return err

    try:
        comparison = build_competitor_comparison(payload)
        return _ok(comparison)
    except ValueError as exc:
        return _error(str(exc), 400, "COMPARISON_VALIDATION_ERROR")


@bp.route("/ask-reviews", methods=["POST"])
def ask_reviews():
    if not _is_authorized():
        return _error("Unauthorized internal service request", 401, "UNAUTHORIZED")

    payload, err = _parse_json_object()
    if err is not None:
        return err

    question = payload.get("question")
    if not isinstance(question, str) or len(question.strip()) < 3:
        return _error("'question' must be at least 3 characters long.", 400, "INVALID_QUESTION")
    if len(question) > 600:
        return _error("'question' exceeds 600 character limit.", 400, "QUESTION_TOO_LONG")

    g.log_meta = {
        "q_chars": len(question),
        "review_count": len(payload.get("reviews") or []),
    }
    try:
        result = answer_review_question(payload)
        return _ok(result)
    except ValueError as exc:
        return _error(str(exc), 400, "ASK_VALIDATION_ERROR")
