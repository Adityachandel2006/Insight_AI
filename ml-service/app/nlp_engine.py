import json
import re
from collections import Counter
from typing import Any, Dict, List

import joblib
import nltk
import numpy as np
from nltk.sentiment.vader import SentimentIntensityAnalyzer

from .absa import (
    AspectSentimentAnalyzer,
    classify_aspect_span,
    extract_aspect_spans,
    generate_aspect_suggestions,
    is_transformer_available,
)
from .emotion_detection import EmotionDetector
from .preprocessing import clean_text, negate_sequence
from .training import MODELS_DIR, load_or_train_models

try:
    nltk.data.find("sentiment/vader_lexicon.zip")
except LookupError:
    nltk.download("vader_lexicon", quiet=True)

ASPECT_TAXONOMY = {
    "Camera": ["camera", "photo", "photos", "picture", "lens", "video", "selfie", "zoom", "shutter", "autofocus"],
    "Battery": ["battery", "charge", "charger", "charging", "power", "drain", "drains", "endurance"],
    "Performance": ["speed", "fast", "slow", "lag", "sluggish", "crash", "crashes", "crashing", "freeze", "freezes", "latency", "performance", "smooth"],
    "Pricing & Billing": ["price", "pricing", "cost", "expensive", "cheap", "value", "billing", "invoice", "overcharged", "double-charged", "refund", "fee", "fees"],
    "Customer Support": ["support", "service", "agent", "ticket", "reply", "response", "help", "chat", "staff"],
    "Delivery & Shipping": ["delivery", "shipping", "shipped", "arrived", "package", "packaging", "box", "courier", "late", "delay", "delayed"],
    "UI & Usability": ["ui", "ux", "interface", "dashboard", "app", "design", "navigation", "checkout", "onboarding", "setup", "intuitive"],
    "Audio & Display": ["sound", "audio", "speaker", "microphone", "anc", "noise", "screen", "display", "oled", "brightness"],
    "Build Quality": ["build", "craftsmanship", "durable", "plastic", "aluminum", "metal", "scratch", "scratches", "sturdy", "flimsy", "chassis"],
}

DOMAIN_NEGATIVE_TERMS = frozenset({
    "drain", "drains", "draining", "overheat", "overheats", "sluggish", "lag", "laggy",
    "freeze", "freezes", "crash", "crashes", "crashing", "broken", "flimsy", "blurry",
    "scratches", "scratch", "overcharged", "double-charged", "delayed", "late", "missing",
    "steep", "expensive", "unhelpful", "rude", "outdated", "buggy", "loose", "resets",
})

DOMAIN_POSITIVE_TERMS = frozenset({
    "love", "crisp", "outstanding", "seamless", "seamlessly", "intuitive", "effortless",
    "premium", "reliable", "dependable", "vibrant", "sharp", "natural", "impressive",
    "helpful", "promptly", "boosted", "delighted", "fast", "smooth",
})

EMOTION_LEXICON = {
    "Joy": ["love", "amazing", "awesome", "great", "excellent", "happy", "pleased", "fantastic", "wonderful", "best", "outstanding", "seamless", "delighted"],
    "Trust": ["reliable", "solid", "accurate", "dependable", "transparent", "trust", "smooth", "consistent", "helpful", "recommend"],
    "Frustration": ["drain", "drains", "slow", "lag", "confusing", "delay", "delayed", "wait", "waited", "reset", "resets", "issue", "problem", "failed", "frustrating", "quickly"],
    "Anger": ["terrible", "worst", "awful", "unacceptable", "crash", "crashes", "crashing", "broken", "overcharged", "double-charged", "refused", "angry", "horrible"],
    "Sadness": ["disappointed", "disappointing", "sad", "unfortunately", "miss", "missing", "poor", "ruin"],
    "Surprise": ["unexpected", "surprisingly", "suddenly", "shocked", "noticeably", "wow", "immediately"],
}

CLAUSE_SPLIT_RE = re.compile(r"\s*(?:[.;!?]|\b(?:but|however|although|though|yet)\b|,)\s*", re.IGNORECASE)


class SentimentIntelligenceEngine:
    def __init__(self, force_retrain: bool = False) -> None:
        self.pipelines, self.metrics = load_or_train_models(force_retrain=force_retrain)
        self.label_encoder = joblib.load(MODELS_DIR / "label_encoder.joblib")
        with open(MODELS_DIR / "model_config.json", "r", encoding="utf-8") as f:
            self.model_config = json.load(f)
        eval_path = MODELS_DIR / "evaluation_results.json"
        if eval_path.exists():
            with open(eval_path, "r", encoding="utf-8") as f:
                self.evaluation_results = json.load(f)
        else:
            self.evaluation_results = {}
        self.selected_model = self.model_config.get("selected_model", "logistic_regression")
        self.vader = SentimentIntensityAnalyzer()
        self.aspect_analyzer = AspectSentimentAnalyzer(ml_predict_fn=self._predict_probs)
        self.emotion_detector = EmotionDetector(force_retrain=force_retrain)

    def _predict_probs(self, text: str, model: str) -> Dict[str, Any]:
        class_names = [str(c) for c in self.label_encoder.classes_]
        per_model = {}

        for name, mdl in self.pipelines.items():
            probs = mdl.predict_proba([text])[0]
            mdl_classes = [
                str(self.label_encoder.inverse_transform([int(c)])[0])
                if isinstance(c, (int, np.integer))
                else str(c)
                for c in mdl.classes_
            ]
            prob_map = {cls: float(p) for cls, p in zip(mdl_classes, probs)}
            pred_label = max(prob_map, key=prob_map.get)
            per_model[name] = {
                "label": str(pred_label),
                "confidence": round(prob_map[pred_label], 4),
                "probabilities": prob_map,
            }

        resolved_model = self.selected_model if model == "best" else model
        if resolved_model in per_model:
            chosen = per_model[resolved_model]["probabilities"]
        else:
            chosen = {
                cls: float(np.mean([per_model[m]["probabilities"].get(cls, 0.0) for m in per_model]))
                for cls in class_names
            }

        vader_scores = self.vader.polarity_scores(text)
        vader_pos = vader_scores["pos"]
        vader_neg = vader_scores["neg"]
        vader_neu = max(0.05, vader_scores["neu"] * 0.45)
        vader_total = vader_pos + vader_neg + vader_neu
        vader_probs = {
            "positive": vader_pos / vader_total,
            "negative": vader_neg / vader_total,
            "neutral": vader_neu / vader_total,
        }

        if "neutral" in chosen:
            # True 3-class calibrated posterior probabilities from the trained classifier(s)
            raw_sum = sum(chosen.get(cls, 0.0) for cls in ("positive", "neutral", "negative")) or 1.0
            pos_p = round(chosen.get("positive", 0.0) / raw_sum, 4)
            neu_p = round(chosen.get("neutral", 0.0) / raw_sum, 4)
            neg_p = round(max(0.0, 1.0 - pos_p - neu_p), 4)
            calibrated = {
                "positive": pos_p,
                "neutral": neu_p,
                "negative": neg_p,
            }
        else:
            # Binary fallback if a 2-class model is ever loaded directly
            ml_pos = chosen.get("positive", 0.5)
            ml_neg = chosen.get("negative", 0.5)
            denom_pn = max(1e-9, ml_pos + ml_neg)
            calibrated = {
                "positive": round(ml_pos / denom_pn, 4),
                "neutral": 0.0,
                "negative": round(ml_neg / denom_pn, 4),
            }

        return {
            "calibrated": calibrated,
            "per_model": per_model,
            "vader_compound": round(float(vader_scores["compound"]), 4),
        }

    def _score_clause(self, clause: str) -> Dict[str, Any]:
        vs = self.vader.polarity_scores(clause)
        ml = self._predict_probs(clause, "ensemble")["calibrated"]
        ml_delta = ml["positive"] - ml["negative"]

        words = set(re.findall(r"[a-zA-Z0-9'-]+", clause.lower()))
        _, neg_tokens = negate_sequence(clause)

        domain_adj = 0.0
        if not neg_tokens:
            domain_adj += 0.28 * len(words & DOMAIN_POSITIVE_TERMS)
            domain_adj -= 0.34 * len(words & DOMAIN_NEGATIVE_TERMS)
        else:
            # Inverted adjustment when clause is negated
            domain_adj -= 0.22 * len(words & DOMAIN_POSITIVE_TERMS)
            domain_adj += 0.18 * len(words & DOMAIN_NEGATIVE_TERMS)

        combined = 0.45 * vs["compound"] + 0.45 * ml_delta + 0.35 * domain_adj
        if combined >= 0.16:
            label = "Positive"
        elif combined <= -0.16:
            label = "Negative"
        else:
            label = "Neutral"

        return {
            "sentiment": label,
            "score": combined,
            "confidence": round(min(0.97, 0.64 + min(1.0, abs(combined)) * 0.32), 4),
        }

    def _extract_aspects_and_clauses(self, text: str) -> Dict[str, Any]:
        extraction = extract_aspect_spans(text)
        clauses = extraction["clauses"]

        pos_indicators: List[str] = []
        neg_indicators: List[str] = []
        for clause in clauses:
            clause_res = classify_aspect_span(clause, "General", self.vader, self._predict_probs)
            if clause_res["sentiment"] == "Positive":
                pos_indicators.append(clause)
            elif clause_res["sentiment"] == "Negative":
                neg_indicators.append(clause)

        aspects: List[Dict[str, Any]] = []
        seen_aspects = set()
        for span in extraction["extracted"]:
            asp_name = span["aspect"]
            if asp_name in seen_aspects:
                continue
            seen_aspects.add(asp_name)
            classified = classify_aspect_span(
                span["mention"], asp_name, self.vader, self._predict_probs
            )
            aspects.append(classified)

        return {
            "aspects": aspects,
            "absent_aspects": extraction["absent_aspects"],
            "pos_indicators": pos_indicators[:5],
            "neg_indicators": neg_indicators[:5],
        }

    def analyze_aspects_only(
        self, text: str, mode: str = "baseline", include_absent: bool = True
    ) -> Dict[str, Any]:
        return self.aspect_analyzer.analyze(
            text=text, include_absent=include_absent, mode=mode
        )

    def detect_emotion_only(self, text: str, method: str = "auto") -> Dict[str, Any]:
        return self.emotion_detector.detect(text=text, method=method)

    def _extract_emotions(self, text: str, calibrated: Dict[str, float]) -> Dict[str, Any]:
        # Strictly decoupled from sentiment polarity (`calibrated`)
        return self.emotion_detector.detect(text=text, method="auto")

    def _extract_important_phrases(self, text: str) -> List[Dict[str, Any]]:
        lr_pipe = self.pipelines["logistic_regression"]
        vec = lr_pipe.named_steps["tfidf"]
        clf = lr_pipe.named_steps["clf"]
        feature_names = vec.get_feature_names_out()
        transformed = vec.transform([text])

        raw_classes = clf.classes_
        classes = [
            str(self.label_encoder.inverse_transform([int(c)])[0])
            if isinstance(c, (int, np.integer))
            else str(c)
            for c in raw_classes
        ]
        pos_idx = classes.index("positive")
        neg_idx = classes.index("negative")

        phrases = []
        nonzero_indices = transformed.nonzero()[1]
        is_binary_coef = clf.coef_.shape[0] == 1
        pos_sign = 1.0 if pos_idx == 1 else -1.0

        for idx in nonzero_indices:
            ngram = str(feature_names[idx])
            tfidf_val = float(transformed[0, idx])
            if is_binary_coef:
                diff = float(clf.coef_[0][idx]) * pos_sign
            else:
                pos_coef = float(clf.coef_[pos_idx][idx])
                neg_coef = float(clf.coef_[neg_idx][idx])
                diff = pos_coef - neg_coef

            polarity = "positive" if diff > 0.12 else "negative" if diff < -0.12 else "neutral"
            weight = round(min(0.99, tfidf_val * (1.0 + abs(diff))), 2)
            phrases.append({
                "phrase": ngram.replace("not_", "not "),
                "polarity": polarity,
                "weight": weight,
            })

        phrases.sort(key=lambda item: item["weight"], reverse=True)
        return phrases[:8]

    def analyze_single(self, text: str, model: str = "ensemble", product_name: str = "") -> Dict[str, Any]:
        cleaned = clean_text(text)
        if not cleaned:
            raise ValueError("Review text cannot be empty.")

        _, negated_tokens = negate_sequence(cleaned)
        prob_info = self._predict_probs(cleaned, model)
        calibrated = prob_info["calibrated"]
        clause_info = self._extract_aspects_and_clauses(cleaned)
        aspects = clause_info["aspects"]

        aspect_sents = {a["sentiment"] for a in aspects}
        has_mixed_aspects = "Positive" in aspect_sents and "Negative" in aspect_sents
        has_mixed_clauses = bool(clause_info["pos_indicators"] and clause_info["neg_indicators"])

        model_top_key = max(calibrated, key=calibrated.get)
        model_top_class = model_top_key.capitalize()
        top_prob = float(calibrated[model_top_key])
        sorted_vals = sorted(calibrated.values(), reverse=True)
        prob_margin = round(float(sorted_vals[0] - sorted_vals[1]), 4)

        is_mixed = bool(has_mixed_aspects or has_mixed_clauses)
        if is_mixed:
            overall_label = "Mixed"
            aspect_confs = [a["confidence"] for a in aspects if a["sentiment"] in ("Positive", "Negative")]
            confidence_score = round(float(np.mean(aspect_confs)), 4) if aspect_confs else round(top_prob, 4)
        else:
            overall_label = model_top_class
            confidence_score = round(top_prob, 4)

        confidence_level = (
            "high"
            if confidence_score >= 0.70 and (is_mixed or prob_margin >= 0.25)
            else ("medium" if confidence_score >= 0.45 and (is_mixed or prob_margin >= 0.10) else "low")
        )

        emotions = self._extract_emotions(cleaned, calibrated)
        important_phrases = self._extract_important_phrases(cleaned)

        if overall_label == "Mixed":
            pos_asps = [a["aspect"] for a in aspects if a["sentiment"] == "Positive"]
            neg_asps = [a["aspect"] for a in aspects if a["sentiment"] == "Negative"]
            explanation = (
                f"Contrasting sentiment detected: positive toward "
                f"{', '.join(pos_asps) if pos_asps else 'certain product strengths'} and negative toward "
                f"{', '.join(neg_asps) if neg_asps else 'specific issues'}. "
                f"3-class model probabilities are Positive={round(calibrated['positive']*100)}%, "
                f"Neutral={round(calibrated['neutral']*100)}%, Negative={round(calibrated['negative']*100)}% "
                f"(base class: {model_top_class}); aspect-level polarity resolves to Mixed."
            )
        elif overall_label == "Positive":
            explanation = (
                f"3-class classifier predicts Positive with calibrated probability {round(calibrated['positive']*100)}% "
                f"(margin +{round(prob_margin*100, 1)} pts)"
                f"{' across ' + ', '.join(a['aspect'] for a in aspects[:2]) if aspects else ''}."
            )
        elif overall_label == "Negative":
            explanation = (
                f"3-class classifier predicts Negative with calibrated probability {round(calibrated['negative']*100)}% "
                f"(margin +{round(prob_margin*100, 1)} pts)"
                f"{' centered on ' + ', '.join(a['aspect'] for a in aspects[:2]) if aspects else ''}."
            )
        else:
            explanation = (
                f"3-class classifier predicts Neutral with calibrated probability {round(calibrated['neutral']*100)}% "
                f"(margin +{round(prob_margin*100, 1)} pts), indicating balanced, mild, or informational feedback."
            )

        urgency = (
            "high"
            if calibrated["negative"] >= 0.65
            or any(w in cleaned.lower() for w in ("crash", "crashing", "double-charged", "overcharged", "broken", "failed"))
            else ("medium" if calibrated["negative"] >= 0.35 or is_mixed else "low")
        )

        return {
            "productName": product_name or None,
            "originalText": cleaned,
            "modelUsed": self.selected_model if model == "best" else model,
            "overallSentiment": overall_label,
            "modelTopClass": model_top_class,
            "isMixedSentiment": is_mixed,
            "confidenceScore": confidence_score,
            "confidenceLevel": confidence_level,
            "predictedClassProbability": round(top_prob, 4),
            "probabilityMargin": prob_margin,
            "calibratedProbabilities": calibrated,
            "modelBreakdown": {
                k: {"label": v["label"], "confidence": v["confidence"], "probabilities": v["probabilities"]}
                for k, v in prob_info["per_model"].items()
            },
            "indicators": {
                "positive": clause_info["pos_indicators"],
                "negative": clause_info["neg_indicators"],
                "negations": negated_tokens[:8],
            },
            "emotions": emotions,
            "importantPhrases": important_phrases,
            "aspects": aspects,
            "urgency": urgency,
            "explanation": explanation,
        }

    def analyze_batch(self, items: List[Dict[str, Any]], model: str = "ensemble") -> Dict[str, Any]:
        results = []
        sentiment_counts = Counter()
        aspect_stats: Dict[str, Dict[str, int]] = {}

        for item in items:
            row_index = item.get("rowIndex")
            text = item.get("text", "")
            product_name = item.get("productName", "")

            try:
                if not isinstance(text, str) or len(text.strip()) < 3:
                    raise ValueError("Review text is empty or shorter than 3 characters.")

                analysis = self.analyze_single(text, model=model, product_name=product_name)
                sentiment_counts[analysis["overallSentiment"]] += 1

                for asp in analysis["aspects"]:
                    asp_name = asp["aspect"]
                    if asp_name not in aspect_stats:
                        aspect_stats[asp_name] = {"Positive": 0, "Neutral": 0, "Negative": 0}
                    aspect_stats[asp_name][asp["sentiment"]] += 1

                results.append({
                    "rowIndex": row_index,
                    "status": "success",
                    "analysis": analysis,
                })
            except Exception as exc:
                results.append({
                    "rowIndex": row_index,
                    "status": "failed",
                    "error": str(exc),
                })

        return {
            "total": len(items),
            "successCount": sum(1 for r in results if r["status"] == "success"),
            "failedCount": sum(1 for r in results if r["status"] == "failed"),
            "sentimentCounts": dict(sentiment_counts),
            "aspectStats": aspect_stats,
            "results": results,
        }
