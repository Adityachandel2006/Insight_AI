"""
Independent Emotion Detection Module for InsightAI.

Supports 6 emotions strictly decoupled from sentiment polarity:
  - Happiness
  - Anger
  - Sadness
  - Frustration
  - Excitement
  - Neutral

Provides three practical approaches in one independent module:
  1. RuleBasedEmotionDetector   (lexicon + negation-aware rule baseline)
  2. SupervisedEmotionClassifier (TF-IDF + imbalance-weighted ML trained on GoEmotions)
  3. TransformerEmotionDetector  (optional pretrained Hugging Face GoEmotions transformer)
"""
from datetime import datetime, timezone
import importlib.util
import json
import os
from pathlib import Path
import re
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.naive_bayes import ComplementNB
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder
from sklearn.svm import LinearSVC
from sklearn.utils.class_weight import compute_class_weight

from .preprocessing import NEGATION_WORDS, clean_text, emotion_preprocessor

EMOTION_LABELS: List[str] = [
    "Happiness",
    "Anger",
    "Sadness",
    "Frustration",
    "Excitement",
    "Neutral",
]

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
MODELS_DIR = Path(__file__).resolve().parent.parent / "saved_models"
EMOTION_MODEL_PATH = MODELS_DIR / "emotion_model.joblib"
EMOTION_LE_PATH = MODELS_DIR / "emotion_label_encoder.joblib"
EMOTION_EVAL_PATH = MODELS_DIR / "emotion_evaluation.json"
RANDOM_STATE = 42

GO_EMOTIONS_NAMES = [
    "admiration", "amusement", "anger", "annoyance", "approval", "caring",
    "confusion", "curiosity", "desire", "disappointment", "disapproval",
    "disgust", "embarrassment", "excitement", "fear", "gratitude", "grief",
    "joy", "love", "nervousness", "optimism", "pride", "realization",
    "relief", "remorse", "sadness", "surprise", "neutral",
]

GO_TO_TARGET_EMOTION: Dict[str, str] = {
    "joy": "Happiness",
    "amusement": "Happiness",
    "gratitude": "Happiness",
    "love": "Happiness",
    "anger": "Anger",
    "disgust": "Anger",
    "sadness": "Sadness",
    "grief": "Sadness",
    "remorse": "Sadness",
    "annoyance": "Frustration",
    "disappointment": "Frustration",
    "disapproval": "Frustration",
    "excitement": "Excitement",
    "neutral": "Neutral",
}

EMOTION_LEXICONS: Dict[str, Tuple[str, ...]] = {
    "Happiness": (
        "happy", "glad", "delighted", "pleased", "joy", "joyful", "grateful",
        "thankful", "thanks", "love", "loved", "loving", "blessed", "smile",
        "wonderful", "cheerful", "satisfied", "emoji_positive",
    ),
    "Excitement": (
        "excited", "exciting", "thrilled", "stoked", "pumped", "hyped",
        "awesome", "amazing", "fantastic", "wow", "incredible", "unbelievable",
        "omg", "yay", "woohoo", "can't wait", "cannot wait", "eager", "brilliant",
    ),
    "Anger": (
        "angry", "furious", "outraged", "livid", "hate", "hated", "scam",
        "fraud", "unacceptable", "disgusting", "pathetic", "trash", "garbage",
        "worst", "terrible", "horrible", "stupid", "idiots", "mad", "rage",
        "infuriating", "emoji_negative",
    ),
    "Sadness": (
        "sad", "sadly", "unhappy", "heartbroken", "depressed", "sorry", "regret",
        "cry", "crying", "tears", "unfortunately", "miss", "missed", "lonely",
        "grief", "miserable", "upset", "hurt", "devastated", "let down",
    ),
    "Frustration": (
        "frustrated", "frustrating", "annoyed", "annoying", "irritated",
        "disappointed", "disappointing", "stuck", "again", "waited", "waiting",
        "freeze", "freezes", "crash", "crashes", "crashing", "broken", "buggy",
        "glitch", "slow", "delay", "delayed", "failing", "failed", "useless",
        "struggle", "struggling", "tired of", "fed up",
    ),
}


def is_transformer_emotion_available() -> bool:
    return (
        os.getenv("ENABLE_TRANSFORMER_EMOTION", "false").lower() == "true"
        and importlib.util.find_spec("transformers") is not None
        and importlib.util.find_spec("torch") is not None
    )


class RuleBasedEmotionDetector:
    """
    Lexicon + negation-aware rule baseline for 6 emotions.
    Distinguishes emotional expression from plain factual sentiment: factual
    statements without explicit affective cues default cleanly to `Neutral`.
    """

    def predict_one(self, text: str) -> Dict[str, Any]:
        cleaned = clean_text(text).lower()
        tokens = re.findall(r"[a-z0-9_']+", cleaned)
        raw_scores: Dict[str, float] = {e: 0.0 for e in EMOTION_LABELS}

        for emotion, cues in EMOTION_LEXICONS.items():
            # Multi-word phrases
            for cue in cues:
                if " " in cue and cue in cleaned:
                    raw_scores[emotion] += 2.2
            # Single-token matches with 2-token backward negation check
            single_cues = {c for c in cues if " " not in c}
            for idx, tok in enumerate(tokens):
                if tok in single_cues:
                    window = tokens[max(0, idx - 2) : idx]
                    if any(w in NEGATION_WORDS or w.endswith("n't") for w in window):
                        # Suppressed when explicitly negated ("not angry", "never disappointed")
                        raw_scores["Neutral"] += 0.6
                    else:
                        raw_scores[emotion] += 1.6

        # Exclamation / emphasis strengthens high-arousal emotions if any emotion is active
        exclamations = cleaned.count("!")
        if exclamations >= 1:
            if raw_scores["Excitement"] > 0:
                raw_scores["Excitement"] += min(1.5, 0.5 * exclamations)
            elif raw_scores["Anger"] > 0:
                raw_scores["Anger"] += min(1.5, 0.5 * exclamations)

        non_neutral_max = max(raw_scores[e] for e in EMOTION_LABELS if e != "Neutral")
        if non_neutral_max < 1.0:
            raw_scores["Neutral"] = max(raw_scores["Neutral"], 2.0)
        else:
            raw_scores["Neutral"] = max(raw_scores["Neutral"], 0.35)

        total = sum(raw_scores.values()) or 1.0
        probs = {e: round(raw_scores[e] / total, 4) for e in EMOTION_LABELS}
        # Re-normalize after rounding
        primary = max(probs, key=probs.get)
        return {
            "primary": primary,
            "confidence": round(probs[primary], 4),
            "probabilities": probs,
            "method": "rule_based",
        }

    def predict(self, texts: List[str]) -> List[str]:
        return [self.predict_one(t)["primary"] for t in texts]


class TransformerEmotionDetector:
    """
    Pretrained Transformer approach (SamLowe/roberta-base-go_emotions) mapped
    to InsightAI's 6 target emotions. Lazy-loaded only when enabled & installed.
    """

    MODEL_ID = "SamLowe/roberta-base-go_emotions"

    def __init__(self) -> None:
        self._pipe = None

    def load(self) -> bool:
        if self._pipe is not None:
            return True
        if not is_transformer_emotion_available():
            return False
        from transformers import pipeline

        self._pipe = pipeline("text-classification", model=self.MODEL_ID, top_k=None)
        return True

    def predict_one(self, text: str) -> Dict[str, Any]:
        if not self.load():
            raise RuntimeError(
                "Pretrained Transformer emotion detector requires ENABLE_TRANSFORMER_EMOTION=true with transformers + torch installed."
            )
        outputs = self._pipe(clean_text(text)[:512])[0]
        agg = {e: 0.0 for e in EMOTION_LABELS}
        for item in outputs:
            lbl = item["label"]
            if lbl in GO_TO_TARGET_EMOTION:
                agg[GO_TO_TARGET_EMOTION[lbl]] += float(item["score"])
        total = sum(agg.values()) or 1.0
        probs = {e: round(agg[e] / total, 4) for e in EMOTION_LABELS}
        primary = max(probs, key=probs.get)
        return {
            "primary": primary,
            "confidence": round(probs[primary], 4),
            "probabilities": probs,
            "method": f"pretrained_transformer ({self.MODEL_ID})",
        }


def _load_go_emotions_splits() -> Dict[str, Tuple[List[str], List[str]]]:
    splits: Dict[str, Tuple[List[str], List[str]]] = {}
    for split in ("train", "validation", "test"):
        pq = DATA_DIR / f"go_emotions_{split}.parquet"
        if not pq.exists():
            raise FileNotFoundError(
                f"Missing {pq}. Download google-research-datasets/go_emotions simplified parquets first."
            )
        df = pd.read_parquet(pq)
        texts: List[str] = []
        labels: List[str] = []
        seen = set()
        for txt, lbls in zip(df["text"], df["labels"]):
            mapped = {GO_TO_TARGET_EMOTION[GO_EMOTIONS_NAMES[int(i)]] for i in lbls if GO_EMOTIONS_NAMES[int(i)] in GO_TO_TARGET_EMOTION}
            if len(mapped) != 1 or not all(GO_EMOTIONS_NAMES[int(i)] in GO_TO_TARGET_EMOTION for i in lbls):
                continue
            cleaned = clean_text(str(txt))
            key = cleaned.lower()
            if len(key) < 3 or key in seen:
                continue
            seen.add(key)
            texts.append(cleaned)
            labels.append(next(iter(mapped)))
        splits[split] = (texts, labels)
    return splits


def _compute_metrics(y_true: np.ndarray, y_pred: np.ndarray, class_names: List[str]) -> Dict[str, Any]:
    indices = list(range(len(class_names)))
    rep = classification_report(
        y_true, y_pred, labels=indices, target_names=class_names, output_dict=True, zero_division=0
    )
    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision_macro": round(float(precision_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "recall_macro": round(float(recall_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "f1_macro": round(float(f1_score(y_true, y_pred, average="macro", zero_division=0)), 4),
        "confusion_matrix": {
            "labels": class_names,
            "matrix": confusion_matrix(y_true, y_pred, labels=indices).tolist(),
        },
        "per_class": {
            c: {
                "precision": round(float(rep[c]["precision"]), 4),
                "recall": round(float(rep[c]["recall"]), 4),
                "f1_score": round(float(rep[c]["f1-score"]), 4),
                "support": int(rep[c]["support"]),
            }
            for c in class_names
        },
    }


def train_and_benchmark_emotions(verbose: bool = True) -> Tuple[Pipeline, LabelEncoder, Dict[str, Any]]:
    """
    Train & compare Emotion Detection approaches on GoEmotions (6 target emotions):
      - Rule-based baseline (`RuleBasedEmotionDetector`)
      - Supervised ML candidates (`LogisticRegression`, `ComplementNB`, `Calibrated LinearSVC`)
    Tuned on Validation Macro F1; evaluated once on held-out Test.
    """
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    splits = _load_go_emotions_splits()
    X_train, y_train = splits["train"]
    X_val, y_val = splits["validation"]
    X_test, y_test = splits["test"]

    le = LabelEncoder()
    y_train_enc = le.fit_transform(y_train)
    y_val_enc = le.transform(y_val)
    y_test_enc = le.transform(y_test)
    class_names = [str(c) for c in le.classes_]

    # 1. Evaluate Rule-Based Baseline on Val & Test
    rule_detector = RuleBasedEmotionDetector()
    rule_val_enc = le.transform(rule_detector.predict(X_val))
    rule_test_enc = le.transform(rule_detector.predict(X_test))
    rule_val_metrics = _compute_metrics(y_val_enc, rule_val_enc, class_names)
    rule_test_metrics = _compute_metrics(y_test_enc, rule_test_enc, class_names)

    # 2. Tune Supervised ML Models on Validation (with class-imbalance power weighting)
    classes_idx = np.unique(y_train_enc)
    raw_bal = compute_class_weight("balanced", classes=classes_idx, y=y_train_enc)

    def _weights(power: float) -> Dict[int, float]:
        return {int(c): float(w ** power) for c, w in zip(classes_idx, raw_bal)}

    candidates = []
    # Logistic Regression grid
    for c_val in (1.0, 2.0):
        for pwr in (0.5, 0.75, 1.0):
            pipe = Pipeline([
                ("tfidf", TfidfVectorizer(preprocessor=emotion_preprocessor, ngram_range=(1, 2), min_df=2, max_features=30000, sublinear_tf=True)),
                ("clf", LogisticRegression(max_iter=1500, C=c_val, class_weight=_weights(pwr), random_state=RANDOM_STATE)),
            ])
            pipe.fit(X_train, y_train_enc)
            vm = _compute_metrics(y_val_enc, pipe.predict(X_val), class_names)
            candidates.append(("supervised_logistic_regression", {"C": c_val, "weight_power": pwr}, pipe, vm))

    # Complement Naive Bayes grid
    for alpha in (0.5, 1.0):
        pipe = Pipeline([
            ("tfidf", TfidfVectorizer(preprocessor=emotion_preprocessor, ngram_range=(1, 2), min_df=2, max_features=30000, sublinear_tf=True)),
            ("clf", ComplementNB(alpha=alpha)),
        ])
        pipe.fit(X_train, y_train_enc)
        vm = _compute_metrics(y_val_enc, pipe.predict(X_val), class_names)
        candidates.append(("supervised_complement_nb", {"alpha": alpha}, pipe, vm))

    # Calibrated Linear SVM grid
    for c_val in (0.25, 0.5):
        for pwr in (0.5, 0.75):
            pipe = Pipeline([
                ("tfidf", TfidfVectorizer(preprocessor=emotion_preprocessor, ngram_range=(1, 2), min_df=2, max_features=30000, sublinear_tf=True)),
                ("clf", CalibratedClassifierCV(LinearSVC(C=c_val, class_weight=_weights(pwr), random_state=RANDOM_STATE), cv=5, method="sigmoid")),
            ])
            pipe.fit(X_train, y_train_enc)
            vm = _compute_metrics(y_val_enc, pipe.predict(X_val), class_names)
            candidates.append(("supervised_calibrated_svm", {"C": c_val, "weight_power": pwr}, pipe, vm))

    # Best per supervised family on Validation Macro F1
    best_by_family: Dict[str, Tuple[Dict[str, Any], Pipeline, Dict[str, Any]]] = {}
    for fam, params, pipe, vm in candidates:
        cur = best_by_family.get(fam)
        if cur is None or (vm["f1_macro"], vm["accuracy"]) > (cur[2]["f1_macro"], cur[2]["accuracy"]):
            best_by_family[fam] = (params, pipe, vm)

    selected_family = max(
        best_by_family.keys(),
        key=lambda f: (best_by_family[f][2]["f1_macro"], best_by_family[f][2]["accuracy"]),
    )
    selected_pipe = best_by_family[selected_family][1]

    # Single evaluation on held-out Test split across Rule-Based & Supervised ML families
    test_results: Dict[str, Any] = {
        "rule_based": {
            "params": {"lexicon_negation_guard": True},
            "validation_metrics": rule_val_metrics,
            "test_metrics": rule_test_metrics,
        }
    }
    for fam, (params, pipe, vm) in best_by_family.items():
        tm = _compute_metrics(y_test_enc, pipe.predict(X_test), class_names)
        test_results[fam] = {
            "params": params,
            "validation_metrics": vm,
            "test_metrics": tm,
        }

    eval_payload = {
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "dataset": "Google Research GoEmotions (simplified, unambiguous single-emotion mapping)",
        "target_emotions": class_names,
        "splits": {
            s: {
                "total": len(splits[s][0]),
                "counts": {c: int(splits[s][1].count(c)) for c in class_names},
            }
            for s in ("train", "validation", "test")
        },
        "selected_ml_approach": selected_family,
        "approaches": test_results,
        "pretrained_transformer_comparison": {
            "model_id": TransformerEmotionDetector.MODEL_ID,
            "installed_on_host": is_transformer_emotion_available(),
            "practical_tradeoffs": {
                "rule_based": "Sub-millisecond latency, zero training data needed, strong interpretability, brittle on sarcasm/implicit phrasing.",
                "supervised_ml": "Fast (~1-2ms inference), trains directly on labelled GoEmotions data, handles n-grams & class imbalance well, smaller footprint (<10MB).",
                "pretrained_transformer": "Highest contextual/sarcasm understanding across unseen phrasing, but ~500MB+ runtime footprint (PyTorch + RoBERTa weights) and 20-80ms CPU latency per text.",
            },
        },
    }

    joblib.dump(selected_pipe, EMOTION_MODEL_PATH)
    joblib.dump(le, EMOTION_LE_PATH)
    with open(EMOTION_EVAL_PATH, "w", encoding="utf-8") as f:
        json.dump(eval_payload, f, indent=2)

    if verbose:
        print("=== InsightAI Emotion Detection Benchmark (GoEmotions 6-Class) ===")
        print(f"Splits -> Train: {eval_payload['splits']['train']['total']}, Val: {eval_payload['splits']['validation']['total']}, Test: {eval_payload['splits']['test']['total']}")
        print(f"{'Approach':<32} {'Test Acc':>9} {'Macro P':>8} {'Macro R':>8} {'Macro F1':>9}")
        for app_name, data in test_results.items():
            tm = data["test_metrics"]
            star = "*" if app_name == selected_family else " "
            print(f"{star}{app_name:<31} {tm['accuracy']:>9.4f} {tm['precision_macro']:>8.4f} {tm['recall_macro']:>8.4f} {tm['f1_macro']:>9.4f}")
        sel_tm = test_results[selected_family]["test_metrics"]
        print(f"\nSelected ML Approach: {selected_family}")
        print(f"Per-Class Test F1: { {k: v['f1_score'] for k, v in sel_tm['per_class'].items()} }")
        print(f"6x6 Confusion Matrix ({class_names}): {sel_tm['confusion_matrix']['matrix']}")

    return selected_pipe, le, eval_payload


class EmotionDetector:
    """
    Standalone Emotion Detection facade supporting Rule-Based, Supervised ML,
    and optional Pretrained Transformer backends, strictly separate from polarity.
    """

    def __init__(self, force_retrain: bool = False) -> None:
        self.rule_detector = RuleBasedEmotionDetector()
        self.transformer_detector = TransformerEmotionDetector()
        if (
            not force_retrain
            and EMOTION_MODEL_PATH.exists()
            and EMOTION_LE_PATH.exists()
            and EMOTION_EVAL_PATH.exists()
        ):
            self.ml_model = joblib.load(EMOTION_MODEL_PATH)
            self.label_encoder = joblib.load(EMOTION_LE_PATH)
            with open(EMOTION_EVAL_PATH, "r", encoding="utf-8") as f:
                self.benchmark_results = json.load(f)
        else:
            self.ml_model, self.label_encoder, self.benchmark_results = train_and_benchmark_emotions(verbose=False)

    def detect(self, text: str, method: str = "auto") -> Dict[str, Any]:
        cleaned = clean_text(text)
        if not cleaned:
            raise ValueError("Text cannot be empty for emotion detection.")

        if method == "transformer":
            raw = self.transformer_detector.predict_one(cleaned)
        elif method == "rule_based":
            raw = self.rule_detector.predict_one(cleaned)
        else:
            # Default 'auto' / 'ml': use trained supervised ML model + expose rule comparison
            probs_arr = self.ml_model.predict_proba([cleaned])[0]
            classes = [str(c) for c in self.label_encoder.classes_]
            probs = {cls: round(float(p), 4) for cls, p in zip(classes, probs_arr)}
            for lbl in EMOTION_LABELS:
                probs.setdefault(lbl, 0.0)
            primary = max(probs, key=probs.get)
            selected_name = self.benchmark_results.get("selected_ml_approach", "supervised_ml")
            raw = {
                "primary": primary,
                "confidence": round(probs[primary], 4),
                "probabilities": probs,
                "method": selected_name,
            }

        sorted_scores = sorted(
            [{"emotion": e, "score": int(round(p * 100))} for e, p in raw["probabilities"].items()],
            key=lambda x: x["score"],
            reverse=True,
        )
        return {
            "primary": raw["primary"],
            "confidence": raw["confidence"],
            "method": raw["method"],
            "probabilities": raw["probabilities"],
            "scores": sorted_scores,
            "transformerAvailable": is_transformer_emotion_available(),
            "sentimentDecoupled": True,
        }


if __name__ == "__main__":
    train_and_benchmark_emotions(verbose=True)
