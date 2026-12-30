# InsightAI Python ML Microservice (`ml-service`)

Flask-based NLP and machine learning microservice powering InsightAI's three-class sentiment classification (`Positive`, `Negative`, `Neutral`), aspect-based sentiment analysis (`Mixed` resolution), 6-class emotion detection, grounded review summarization, and competitor comparison.

## Architecture & Modules

- `app/__init__.py`: Flask application factory loading trained artifacts **once at startup**, configuring `MAX_CONTENT_LENGTH` (default 2 MB), non-PII API request logging, and centralized JSON error handling.
- `app/routes.py`: Validated REST endpoints (`POST /predict`, `POST /predict/batch`, `GET /health`, `GET /models`, `POST /summarize`, plus internal aliases `/analyze`, `/analyze-batch`, `/analyze-aspects`, `/detect-emotion`, `/summarize-reviews`, `/compare-products`).
- `app/preprocessing.py`: Lowercasing, HTML/URL stripping, whitespace normalization, elongation collapsing (`soooo` → `soo`), emoji/emoticon sentiment tokens, exact word-boundary negation scoping (`not_<word>`), and safe stopword filtering.
- `app/dataset.py` & `app/training.py`: Leakage-free 3-class customer review training (`sealuzh/app_reviews`) with smoothed inverse-frequency class weights, Validation Macro-F1 tuning, and saved `.joblib` + `.json` artifacts under `saved_models/`.
- `app/absa.py`: Independent `AspectSentimentAnalyzer` extracting product aspects (`Battery`, `Camera`, `Price`, `Display`, `Performance`, `Delivery`, `Customer Service`, `Product Quality`, `Audio`, `UI & Usability`), supporting clauses, and missing aspects.
- `app/emotion_detection.py`: Independent 6-class `EmotionDetector` (`Happiness`, `Anger`, `Sadness`, `Frustration`, `Excitement`, `Neutral`) decoupled from sentiment polarity, comparing Rule-Based, Supervised ML (GoEmotions), and optional Pretrained Transformer (`ENABLE_TRANSFORMER_EMOTION=true`).
- `app/summarizer.py` & `app/comparator.py`: Evidence-grounded review summarization and sample-size-aware competitor comparison.

## Setup & Running the Service

From `ml-service/`:

```powershell
# 1. Activate or create virtual environment & install dependencies
.\venv\Scripts\pip.exe install -r requirements.txt

# 2. (Optional) Re-run training pipelines to regenerate saved_models/
.\venv\Scripts\python.exe -m app.training
.\venv\Scripts\python.exe -m app.emotion_detection

# 3. Start the Flask microservice (default port 5001)
.\venv\Scripts\python.exe run.py
```

### Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `FLASK_PORT` | `5001` | HTTP port bound by `run.py` |
| `FLASK_DEBUG` | `false` | Enable Flask debug reloader |
| `ML_SERVICE_SECRET` | `dev-insightai-internal-secret-change-me` | Shared `X-Internal-API-Key` header required on `POST` routes (empty disables auth) |
| `MAX_REQUEST_BYTES` | `2097152` (2 MB) | Maximum allowed request body size (`413` returned if exceeded) |
| `LOG_LEVEL` | `INFO` | Structured logger level (`insightai.ml`) |
| `ENABLE_TRANSFORMER_ABSA` | `false` | Optional Hugging Face transformer mode for ABSA |
| `ENABLE_TRANSFORMER_EMOTION` | `false` | Optional pretrained RoBERTa emotion pipeline |

## Running Automated Tests

```powershell
cd ml-service
.\venv\Scripts\python.exe -m pytest -v
```

---

## API Endpoints

All `POST` routes require `Content-Type: application/json` and `X-Internal-API-Key: <ML_SERVICE_SECRET>` (unless `ML_SERVICE_SECRET` is unset). Error responses return consistent JSON:

```json
{
  "success": false,
  "error": "Descriptive validation or server error message",
  "code": "EMPTY_TEXT",
  "requestId": "a1b2c3d4e5f6"
}
```

### 1. `GET /health`
Returns service health and startup model-load status.

```json
{
  "success": true,
  "status": "ok",
  "service": "insightai-ml-service",
  "version": "2.0.0",
  "modelsLoaded": true,
  "loadedAtUtc": "2026-12-08T07:20:00+00:00",
  "selectedModel": "logistic_regression",
  "emotionModel": "supervised_logistic_regression"
}
```

### 2. `GET /models`
Lists available sentiment, emotion, and aspect models with versions, classes, and evaluation metrics.

### 3. `POST /predict`
Analyzes a single customer review and returns sentiment, confidence, calibrated probabilities, aspects, and emotion.

**Request:**
```json
{
  "text": "Camera and display are great, though battery drains fast!",
  "model": "ensemble",
  "productName": "InsightPhone"
}
```
- `model` (optional): `"ensemble"` (default), `"best"`, `"logistic_regression"`, `"svm"`, `"naive_bayes"`, `"complement_nb"`

**Response (`200 OK`):** Includes `sentiment` (`overallSentiment`), `confidence` (`confidenceScore`), `confidenceLevel`, `calibratedProbabilities`, `aspects` (with `supportingText`), `emotion` (`emotions`), `importantPhrases`, `urgency`, and `explanation`.

### 4. `POST /predict/batch`
Analyzes up to `250` reviews per request.

**Request:**
```json
{
  "reviews": [
    "Fast shipping and crisp screen!",
    { "text": "Battery drains before noon.", "productName": "InsightPhone" }
  ],
  "model": "ensemble"
}
```
**Response (`200 OK`):** Includes `total`, `successCount`, `failedCount`, `sentimentCounts`, `aspectStats`, and `predictions` (`results`).

### 5. `POST /summarize`
Generates an evidence-grounded business summary from either a raw `"reviews"` list (up to `250` items) or pre-aggregated review evidence (`totalReviews`, `sentimentCounts`, `aspectAggregates`, `positiveSamples`, `negativeSamples`).

**Request (raw review collection):**
```json
{
  "reviews": [
    "Camera photos are super crisp.",
    "Battery drains way too fast.",
    "Battery barely lasts half a day."
  ]
}
```
**Response (`200 OK`):** Includes `evidenceStatus`, `executiveSummary`, `positiveSummary`, `negativeSummary`, `appreciatedFeatures`, `recurringComplaints`, `isolatedComments`, `keyTakeaways`, and `suggestedImprovements`.

### Additional Specialized Endpoints
- `POST /analyze-aspects`: Standalone ABSA returning `aspects` (`supportingText`, `matchedKeywords`), `missingAspects`, and `improvementSuggestions`.
- `POST /detect-emotion`: Standalone sentiment-decoupled 6-class emotion detection (`method`: `"auto" | "ml" | "rule_based" | "transformer"`).
- `GET /emotions/benchmark`: GoEmotions evaluation comparison across Rule-Based vs. Supervised ML approaches.
- `POST /compare-products`: Sample-size-aware competitor comparison across multiple products.
