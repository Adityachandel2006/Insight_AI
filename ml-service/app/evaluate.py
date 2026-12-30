"""
Three-class evaluation, probability calibration metrics, and error-analysis
utilities for InsightAI.
"""
from typing import Any, Dict, List, Optional

import numpy as np
from sklearn.metrics import (
    accuracy_score,
    brier_score_loss,
    classification_report,
    confusion_matrix,
    f1_score,
    log_loss,
    precision_score,
    recall_score,
)

from .preprocessing import CONTRAST_WORDS, negate_sequence


def compute_classification_metrics(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    class_names: List[str],
    y_proba: Optional[np.ndarray] = None,
) -> Dict[str, Any]:
    """Compute Accuracy, Macro Precision/Recall/F1, per-class scores, CM, and calibration."""
    acc = float(accuracy_score(y_true, y_pred))
    prec_macro = float(precision_score(y_true, y_pred, average="macro", zero_division=0))
    rec_macro = float(recall_score(y_true, y_pred, average="macro", zero_division=0))
    f1_macro = float(f1_score(y_true, y_pred, average="macro", zero_division=0))
    f1_weighted = float(f1_score(y_true, y_pred, average="weighted", zero_division=0))

    label_indices = list(range(len(class_names)))
    cm = confusion_matrix(y_true, y_pred, labels=label_indices).tolist()
    report = classification_report(
        y_true,
        y_pred,
        labels=label_indices,
        target_names=class_names,
        output_dict=True,
        zero_division=0,
    )

    per_class = {}
    for cls_name in class_names:
        row = report.get(cls_name, {})
        per_class[cls_name] = {
            "precision": round(float(row.get("precision", 0.0)), 4),
            "recall": round(float(row.get("recall", 0.0)), 4),
            "f1_score": round(float(row.get("f1-score", 0.0)), 4),
            "support": int(row.get("support", 0)),
        }

    result: Dict[str, Any] = {
        "accuracy": round(acc, 4),
        "precision_macro": round(prec_macro, 4),
        "recall_macro": round(rec_macro, 4),
        "f1_macro": round(f1_macro, 4),
        "f1_weighted": round(f1_weighted, 4),
        "confusion_matrix": {
            "labels": class_names,
            "matrix": cm,
        },
        "per_class": per_class,
    }

    if y_proba is not None:
        ll = float(log_loss(y_true, y_proba, labels=label_indices))
        # Multi-class Brier score (mean squared probability error across classes)
        one_hot = np.eye(len(class_names))[y_true]
        brier_multi = float(np.mean(np.sum((y_proba - one_hot) ** 2, axis=1)))
        # Per-class Brier
        brier_per_cls = {
            cls_name: round(float(brier_score_loss((y_true == idx).astype(int), y_proba[:, idx])), 4)
            for idx, cls_name in enumerate(class_names)
        }
        result["calibration"] = {
            "log_loss": round(ll, 4),
            "brier_score_multiclass": round(brier_multi, 4),
            "brier_per_class": brier_per_cls,
        }

    return result


def _categorize_error(text: str) -> str:
    tokens, neg_tokens = negate_sequence(text)
    lower = text.lower()
    if any(w in tokens for w in CONTRAST_WORDS):
        return "contrast_or_mixed_clause"
    if neg_tokens or "n't" in lower or " not " in f" {lower} ":
        return "complex_negation_scope"
    if len(tokens) <= 5:
        return "short_or_context_dependent"
    if "?" in text:
        return "question_or_support_request"
    return "subtle_star_boundary_ambiguity"


def perform_error_analysis(
    texts: List[str],
    y_true: np.ndarray,
    y_pred: np.ndarray,
    y_proba: Optional[np.ndarray],
    class_names: List[str],
    max_examples: int = 12,
) -> Dict[str, Any]:
    mistakes = []
    category_counts: Dict[str, int] = {}
    pair_counts: Dict[str, int] = {}

    for idx, (txt, true_idx, pred_idx) in enumerate(zip(texts, y_true, y_pred)):
        if true_idx == pred_idx:
            continue
        actual_lbl = class_names[int(true_idx)]
        pred_lbl = class_names[int(pred_idx)]
        conf = float(np.max(y_proba[idx])) if y_proba is not None else 0.33
        cat = _categorize_error(txt)
        category_counts[cat] = category_counts.get(cat, 0) + 1
        pair_key = f"{actual_lbl}->{pred_lbl}"
        pair_counts[pair_key] = pair_counts.get(pair_key, 0) + 1
        mistakes.append({
            "text": txt[:240],
            "actual": actual_lbl,
            "predicted": pred_lbl,
            "predicted_probability": round(conf, 4),
            "error_type": cat,
        })

    mistakes.sort(key=lambda item: item["predicted_probability"], reverse=True)
    neutral_misses = [m for m in mistakes if m["actual"] == "neutral" or m["predicted"] == "neutral"][: max_examples // 2]
    polarity_flips = [
        m for m in mistakes
        if {m["actual"], m["predicted"]} == {"positive", "negative"}
    ][: max_examples // 2]

    return {
        "total_errors": len(mistakes),
        "total_evaluated": len(texts),
        "error_rate": round(len(mistakes) / max(1, len(texts)), 4),
        "confusion_pair_counts": dict(
            sorted(pair_counts.items(), key=lambda x: x[1], reverse=True)
        ),
        "error_type_breakdown": dict(
            sorted(category_counts.items(), key=lambda x: x[1], reverse=True)
        ),
        "top_neutral_confusion_examples": neutral_misses,
        "top_polarity_flip_examples": polarity_flips,
    }
