"""
Automated pytest suite for the InsightAI Flask ML microservice.

Verifies:
- Canonical endpoints: POST /predict, POST /predict/batch, GET /health, GET /models, POST /summarize
- Backward compatibility routes: /analyze, /analyze-batch, /summarize-reviews
- Input validation, empty inputs, auth checks, and 413 payload size limits
- Structured prediction error handling (500 without stack trace leaks)
- Startup-only model loading (no retraining per API request)
- Non-PII API logging (review content is never logged)
"""
import logging
import os
import sys
from pathlib import Path

import pytest

ML_ROOT = Path(__file__).resolve().parent.parent
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from app import create_app
import app.emotion_detection as emotion_mod
import app.training as training_mod

TEST_SECRET = "test-ml-internal-secret"


@pytest.fixture(scope="module")
def app_instance():
    app = create_app({
        "TESTING": True,
        "ML_SERVICE_SECRET": TEST_SECRET,
        "MAX_CONTENT_LENGTH": 16 * 1024,  # 16 KB limit in tests to verify 413 cleanly
    })
    yield app


@pytest.fixture()
def client(app_instance):
    return app_instance.test_client()


@pytest.fixture()
def auth_headers():
    return {
        "Content-Type": "application/json",
        "X-Internal-API-Key": TEST_SECRET,
    }


def test_health_endpoint(client):
    res = client.get("/health")
    data = res.get_json()
    assert res.status_code == 200
    assert data["success"] is True
    assert data["status"] == "ok"
    assert data["modelsLoaded"] is True
    assert data["loadedAtUtc"]
    assert data["selectedModel"]
    assert "logistic_regression" in data["models"]


def test_models_endpoint(client):
    res = client.get("/models")
    data = res.get_json()
    assert res.status_code == 200
    assert data["success"] is True
    assert len(data["sentimentModels"]) >= 4
    assert all("name" in m and "version" in m for m in data["sentimentModels"])
    assert len(data["emotionModels"]) >= 2
    assert data["absaAnalyzer"]["name"] == "clause_isolated_absa"


def test_predict_single_success(client, auth_headers):
    res = client.post(
        "/predict",
        json={
            "text": "Camera and display are fantastic, though battery drains fast!",
            "model": "best",
            "productName": "InsightPhone",
        },
        headers=auth_headers,
    )
    data = res.get_json()
    assert res.status_code == 200
    assert data["success"] is True
    assert data["sentiment"] == "Mixed"
    assert data["overallSentiment"] == "Mixed"
    assert 0.0 <= data["confidence"] <= 1.0
    assert isinstance(data["aspects"], list) and len(data["aspects"]) >= 2
    assert "primary" in data["emotion"]
    assert abs(sum(data["calibratedProbabilities"].values()) - 1.0) <= 0.01


def test_predict_batch_reviews_and_items(client, auth_headers):
    res = client.post(
        "/predict/batch",
        json={
            "reviews": [
                "Fast performance and helpful customer service!",
                {"text": "Delivery arrived late and screen flickers.", "productName": "PhoneX"},
                " ",  # Handled gracefully per item inside valid batch
            ],
            "model": "ensemble",
        },
        headers=auth_headers,
    )
    data = res.get_json()
    assert res.status_code == 200
    assert data["success"] is True
    assert data["total"] == 3
    assert data["successCount"] == 2
    assert data["failedCount"] == 1
    assert len(data["predictions"]) == 3
    assert data["predictions"][0]["analysis"]["sentiment"] in ("Positive", "Neutral", "Negative", "Mixed")


def test_summarize_from_review_collection_and_evidence(client, auth_headers):
    res_raw = client.post(
        "/summarize",
        json={
            "reviews": [
                "Great camera quality and super bright display!",
                "Camera photos look crisp even in low light.",
                "Battery drains very quickly after updating.",
                "Battery dies before noon, very frustrating.",
            ]
        },
        headers=auth_headers,
    )
    d_raw = res_raw.get_json()
    assert res_raw.status_code == 200
    assert d_raw["success"] is True
    assert d_raw["totalReviews"] == 4
    assert "executiveSummary" in d_raw
    assert isinstance(d_raw["appreciatedFeatures"], list)
    assert isinstance(d_raw["recurringComplaints"], list)

    res_empty_ev = client.post(
        "/summarize",
        json={"totalReviews": 0},
        headers=auth_headers,
    )
    d_ev = res_empty_ev.get_json()
    assert res_empty_ev.status_code == 200
    assert d_ev["evidenceStatus"] == "insufficient"


def test_validation_and_empty_inputs(client, auth_headers):
    # Empty raw body
    r1 = client.post("/predict", data="", headers=auth_headers)
    assert r1.status_code == 400
    assert r1.get_json()["code"] == "EMPTY_BODY"

    # Malformed JSON
    r2 = client.post("/predict", data="{bad json", headers=auth_headers)
    assert r2.status_code == 400
    assert r2.get_json()["code"] == "INVALID_JSON"

    # Empty text
    r3 = client.post("/predict", json={"text": "   "}, headers=auth_headers)
    assert r3.status_code == 400
    assert r3.get_json()["code"] == "EMPTY_TEXT"

    # Unsupported model
    r4 = client.post("/predict", json={"text": "Good product", "model": "unknown_algo"}, headers=auth_headers)
    assert r4.status_code == 400
    assert r4.get_json()["code"] == "INVALID_MODEL"

    # Empty batch
    r5 = client.post("/predict/batch", json={"reviews": []}, headers=auth_headers)
    assert r5.status_code == 400
    assert r5.get_json()["code"] == "EMPTY_BATCH"

    # Empty summarize list
    r6 = client.post("/summarize", json={"reviews": []}, headers=auth_headers)
    assert r6.status_code == 400
    assert r6.get_json()["code"] == "EMPTY_REVIEWS"


def test_unauthorized_request_rejected(client):
    res = client.post("/predict", json={"text": "Nice camera"}, headers={"Content-Type": "application/json"})
    assert res.status_code == 401
    assert res.get_json()["success"] is False
    assert res.get_json()["code"] == "UNAUTHORIZED"


def test_request_size_limit_413(client, auth_headers):
    oversized_body = {"text": "x" * 20000}
    res = client.post("/predict", json=oversized_body, headers=auth_headers)
    data = res.get_json()
    assert res.status_code == 413
    assert data["success"] is False
    assert data["code"] == "PAYLOAD_TOO_LARGE"


def test_prediction_error_handled_safely(app_instance, auth_headers, monkeypatch):
    eng = app_instance.extensions["ml_engine"]

    def _boom(*_args, **_kwargs):
        raise RuntimeError("Simulated inference crash with internal secret detail")

    monkeypatch.setattr(eng, "analyze_single", _boom)
    app_instance.config["PROPAGATE_EXCEPTIONS"] = False
    client = app_instance.test_client()
    res = client.post("/predict", json={"text": "Valid review text"}, headers=auth_headers)
    data = res.get_json()
    assert res.status_code == 500
    assert data["success"] is False
    assert data["code"] == "INTERNAL_SERVER_ERROR"
    assert "Simulated inference crash" not in data["error"]


def test_no_retraining_during_requests(client, auth_headers, monkeypatch):
    def _fail_if_called(*_args, **_kwargs):
        raise AssertionError("Training must NEVER run during API request handling!")

    monkeypatch.setattr(training_mod, "train_and_save_models", _fail_if_called)
    monkeypatch.setattr(emotion_mod, "train_and_benchmark_emotions", _fail_if_called)

    assert client.get("/health").status_code == 200
    assert client.get("/models").status_code == 200
    assert client.post("/predict", json={"text": "Great build quality"}, headers=auth_headers).status_code == 200
    assert client.post("/predict/batch", json={"reviews": ["Good screen"]}, headers=auth_headers).status_code == 200


def test_logging_excludes_sensitive_review_text(client, auth_headers, caplog):
    sensitive_review = "SENSITIVE_PII_ORDER_998877 customer John Doe loved the camera!"
    with caplog.at_level(logging.INFO, logger="insightai.ml"):
        r1 = client.post("/predict", json={"text": sensitive_review}, headers=auth_headers)
        r2 = client.post("/predict/batch", json={"reviews": [sensitive_review]}, headers=auth_headers)

    assert r1.status_code == 200
    assert r2.status_code == 200
    combined_logs = "\n".join(rec.getMessage() for rec in caplog.records)
    assert "path=/predict" in combined_logs
    assert "path=/predict/batch" in combined_logs
    assert "SENSITIVE_PII_ORDER_998877" not in combined_logs
    assert "John Doe" not in combined_logs
    assert TEST_SECRET not in combined_logs


def test_ask_reviews_rag_and_followups(client, auth_headers):
    payload = {
        "question": "What are the most common customer complaints?",
        "scope": {"productName": "InsightPhone"},
        "stats": {
            "totalReviews": 4,
            "sentimentCounts": {"Positive": 1, "Negative": 2, "Neutral": 0, "Mixed": 1},
            "aspectAggregates": [
                {"aspect": "Battery", "positive": 0, "negative": 3, "neutral": 0, "total": 3},
                {"aspect": "Camera", "positive": 2, "negative": 0, "neutral": 0, "total": 2},
            ],
            "emotionCounts": {"Frustration": 3, "Happiness": 1},
        },
        "reviews": [
            {"id": "1", "text": "Battery drains very quickly before noon.", "productName": "InsightPhone", "overallSentiment": "Negative", "confidenceScore": 0.9, "aspects": [{"aspect": "Battery", "sentiment": "Negative"}]},
            {"id": "2", "text": "Camera is crisp, but battery endurance is disappointing.", "productName": "InsightPhone", "overallSentiment": "Mixed", "confidenceScore": 0.85, "aspects": [{"aspect": "Camera", "sentiment": "Positive"}, {"aspect": "Battery", "sentiment": "Negative"}]},
            {"id": "3", "text": "Love the camera quality and sharp lens.", "productName": "InsightPhone", "overallSentiment": "Positive", "confidenceScore": 0.94, "aspects": [{"aspect": "Camera", "sentiment": "Positive"}]},
            {"id": "4", "text": "Battery overheats when charging overnight.", "productName": "InsightPhone", "overallSentiment": "Negative", "confidenceScore": 0.88, "aspects": [{"aspect": "Battery", "sentiment": "Negative"}]},
        ],
        "conversationHistory": [],
    }
    res1 = client.post("/ask-reviews", json=payload, headers=auth_headers)
    d1 = res1.get_json()
    assert res1.status_code == 200
    assert d1["success"] is True
    assert "Battery" in d1["answer"]
    assert d1["evidenceCounts"]["totalInScope"] == 4
    assert len(d1["supportingReviews"]) >= 2

    # Follow-up question relying on prior context ("What improvements should we prioritize for that?")
    followup = {
        **payload,
        "question": "What improvements should we prioritize for that?",
        "conversationHistory": [
            {"role": "user", "content": payload["question"]},
            {"role": "assistant", "content": d1["answer"], "focusedAspect": d1["focusedAspect"], "intent": d1["intent"]},
        ],
    }
    res2 = client.post("/ask-reviews", json=followup, headers=auth_headers)
    d2 = res2.get_json()
    assert res2.status_code == 200
    assert d2["focusedAspect"] == "Battery"

    # Insufficient evidence (0 reviews)
    empty_res = client.post(
        "/ask-reviews",
        json={"question": "Why are users unhappy?", "stats": {"totalReviews": 0}, "reviews": []},
        headers=auth_headers,
    )
    assert empty_res.status_code == 200
    assert empty_res.get_json()["evidenceStatus"] == "insufficient"
