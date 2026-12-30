"""
Senior QA Edge-Case & Behavior Suite for InsightAI Python ML Service.

Covers:
- Positive, Negative, Neutral, and Mixed multi-aspect reviews
- Empty inputs and boundary/very-long review lengths
- Exact negation scoping (and non-negation words like 'know'/'innovation')
- Sarcasm limitation checks (explicitly testing ironic praise + failure phrasing)
- Bulk prediction edge cases and batch limits
"""
import sys
from pathlib import Path

import pytest

ML_ROOT = Path(__file__).resolve().parent.parent
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from app import create_app
from app.preprocessing import negate_sequence

TEST_SECRET = "qa-ml-internal-secret"


@pytest.fixture(scope="module")
def qa_client():
    app = create_app({
        "TESTING": True,
        "ML_SERVICE_SECRET": TEST_SECRET,
        "MAX_CONTENT_LENGTH": 2 * 1024 * 1024,
    })
    return app.test_client()


@pytest.fixture()
def qa_headers():
    return {
        "Content-Type": "application/json",
        "X-Internal-API-Key": TEST_SECRET,
    }


def test_ml_positive_review(qa_client, qa_headers):
    res = qa_client.post(
        "/predict",
        json={
            "text": "Awesome camera quality, super smooth performance, fast delivery and great battery life!",
            "model": "best",
        },
        headers=qa_headers,
    )
    data = res.get_json()
    assert res.status_code == 200
    assert data["sentiment"] == "Positive"
    assert data["calibratedProbabilities"]["positive"] > 0.50


def test_ml_negative_review(qa_client, qa_headers):
    res = qa_client.post(
        "/predict",
        json={
            "text": "Terrible product quality, battery drains terribly fast, and customer service never replied.",
            "model": "best",
        },
        headers=qa_headers,
    )
    data = res.get_json()
    assert res.status_code == 200
    assert data["sentiment"] == "Negative"
    assert data["calibratedProbabilities"]["negative"] > 0.50


def test_ml_neutral_review(qa_client, qa_headers):
    res = qa_client.post(
        "/predict",
        json={
            "text": "App is good but crashes sometimes when opening settings, could use one more update.",
            "model": "best",
        },
        headers=qa_headers,
    )
    data = res.get_json()
    assert res.status_code == 200
    assert data["sentiment"] in ("Neutral", "Mixed")
    assert data["calibratedProbabilities"]["neutral"] >= 0.25


def test_ml_mixed_multi_aspect_review(qa_client, qa_headers):
    res = qa_client.post(
        "/predict",
        json={
            "text": "Camera and display look crisp and bright, however battery drains very fast!",
            "model": "ensemble",
        },
        headers=qa_headers,
    )
    data = res.get_json()
    assert res.status_code == 200
    assert data["sentiment"] == "Mixed"
    aspect_map = {a["aspect"]: a["sentiment"] for a in data["aspects"]}
    assert aspect_map.get("Camera") == "Positive"
    assert aspect_map.get("Display") == "Positive"
    assert aspect_map.get("Battery") == "Negative"


def test_ml_empty_and_short_inputs(qa_client, qa_headers):
    for bad in ("", "   ", "ok"):
        res = qa_client.post("/predict", json={"text": bad}, headers=qa_headers)
        assert res.status_code == 400
        assert res.get_json()["success"] is False


def test_ml_very_long_review_and_limit_guard(qa_client, qa_headers):
    # Just inside MAX_TEXT_LENGTH (10,000 chars): accepted cleanly
    long_valid = ("Great camera quality and reliable software. " * 210).strip()
    assert 8000 <= len(long_valid) <= 10000
    res_ok = qa_client.post("/predict", json={"text": long_valid, "model": "best"}, headers=qa_headers)
    assert res_ok.status_code == 200
    assert res_ok.get_json()["sentiment"] == "Positive"

    # Over MAX_TEXT_LENGTH: rejected cleanly with 400 TEXT_TOO_LONG
    too_long = "a" * 10001
    res_err = qa_client.post("/predict", json={"text": too_long}, headers=qa_headers)
    assert res_err.status_code == 400
    assert res_err.get_json()["code"] == "TEXT_TOO_LONG"


def test_ml_negation_scoping_and_false_trigger_guard(qa_client, qa_headers):
    # Ensure words containing 'no' or 'not' substrings are NOT treated as negation triggers
    tokens, negs = negate_sequence("I know innovation works smoothly without issues.")
    assert "not_works" not in negs
    assert "not_innovation" not in tokens

    res = qa_client.post(
        "/predict",
        json={
            "text": "Customer support did not help and the battery is not good at all.",
            "model": "vivekn_nb",
        },
        headers=qa_headers,
    )
    data = res.get_json()
    assert res.status_code == 200
    assert data["sentiment"] == "Negative"
    assert any(tok.startswith("not_") for tok in data["indicators"]["negations"])


def test_ml_sarcasm_limitation_documented_behavior(qa_client, qa_headers):
    """
    Known NLP limitation: classical linear/lexicon models do not deeply understand
    ironic praise paired with minor failure ("Oh awesome, it crashed right before
    my demo, truly fantastic!"). Assert clean valid output and verify how ironic
    positive tokens reduce certainty or split probabilities without crashing.
    """
    res = qa_client.post(
        "/predict",
        json={
            "text": "Oh awesome, it crashed right before my demo, truly fantastic experience!",
            "model": "ensemble",
        },
        headers=qa_headers,
    )
    data = res.get_json()
    assert res.status_code == 200
    assert data["sentiment"] in ("Negative", "Mixed", "Positive", "Neutral")
    probs = data["calibratedProbabilities"]
    assert abs(sum(probs.values()) - 1.0) <= 0.01
    # Documented limitation check: ironic 'awesome'/'fantastic' competes directly with 'crashed'
    assert probs["positive"] > 0.10


def test_ml_bulk_prediction_and_oversized_batch(qa_client, qa_headers):
    res = qa_client.post(
        "/predict/batch",
        json={
            "reviews": [
                "Great camera quality!",
                "Terrible customer service and late delivery.",
                "",  # invalid item isolated cleanly inside valid batch
                "Camera is sharp, though battery drains fast.",
            ],
            "model": "ensemble",
        },
        headers=qa_headers,
    )
    data = res.get_json()
    assert res.status_code == 200
    assert data["total"] == 4
    assert data["successCount"] == 3
    assert data["failedCount"] == 1

    oversized = qa_client.post(
        "/predict/batch",
        json={"reviews": ["Good app"] * 251},
        headers=qa_headers,
    )
    assert oversized.status_code == 400
    assert oversized.get_json()["code"] == "BATCH_TOO_LARGE"
