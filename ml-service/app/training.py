"""
Leakage-free three-class (Negative / Neutral / Positive) training, class-imbalance
handling, validation hyperparameter tuning, evaluation, and artifact persistence
pipeline for InsightAI.

Candidate 3-class models trained on Hugging Face `sealuzh/app_reviews`
(1-2 stars=negative, 3 stars=neutral, 4-5 stars=positive):
  1. `naive_bayes`: TF-IDF + MultinomialNB (with tuned sample weighting)
  2. `complement_nb`: TF-IDF + ComplementNB (designed for imbalanced text)
  3. `logistic_regression`: TF-IDF + Multinomial LogisticRegression (tuned C + class weights)
  4. `svm`: TF-IDF + LinearSVC (class-weighted) wrapped in CalibratedClassifierCV

Also evaluates `unbalanced_baseline` (LogisticRegression with class_weight=None) on
Validation/Test to verify the empirical impact of imbalance handling on Neutral recall
and Macro F1.
"""
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.naive_bayes import ComplementNB, MultinomialNB
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder
from sklearn.svm import LinearSVC
from sklearn.utils.class_weight import compute_class_weight

from .dataset import ThreeClassDatasetSplits, load_three_class_splits
from .evaluate import compute_classification_metrics, perform_error_analysis
from .preprocessing import SAFE_STOPWORDS, negation_preprocessor
from .vivekn_nb import ViveknEnhancedNB

MODELS_DIR = Path(__file__).resolve().parent.parent / "saved_models"
RANDOM_STATE = 42


def _make_tfidf(
    ngram_range: Tuple[int, int] = (1, 2),
    min_df: int = 2,
    max_features: int = 25000,
    sublinear_tf: bool = True,
) -> TfidfVectorizer:
    return TfidfVectorizer(
        preprocessor=negation_preprocessor,
        stop_words=list(SAFE_STOPWORDS),
        ngram_range=ngram_range,
        min_df=min_df,
        max_features=max_features,
        sublinear_tf=sublinear_tf,
    )


def _compute_power_class_weights(y_train_enc: np.ndarray, power: float) -> Dict[int, float]:
    """
    Compute smoothed inverse class weights w_c = (N / (K * N_c)) ** power
    strictly from training labels. power=1.0 equals 'balanced'; power=0.0 is uniform.
    """
    classes = np.unique(y_train_enc)
    if power <= 0.0:
        return {int(c): 1.0 for c in classes}
    raw_balanced = compute_class_weight(class_weight="balanced", classes=classes, y=y_train_enc)
    return {int(c): float(w ** power) for c, w in zip(classes, raw_balanced)}


def _fit_and_score_trial(
    model_family: str,
    params: Dict[str, Any],
    X_train: List[str],
    y_train_enc: np.ndarray,
    X_val: List[str],
    y_val_enc: np.ndarray,
    class_names: List[str],
) -> Tuple[Pipeline, Dict[str, Any]]:
    tfidf = _make_tfidf(
        ngram_range=params["ngram_range"],
        min_df=params.get("min_df", 2),
        max_features=params.get("max_features", 25000),
        sublinear_tf=params.get("sublinear_tf", True),
    )

    weight_power = params.get("weight_power", 0.0)
    cls_weights = _compute_power_class_weights(y_train_enc, weight_power)
    sample_weights = np.array([cls_weights[int(y)] for y in y_train_enc], dtype=float)

    fit_params: Dict[str, Any] = {}
    if model_family == "naive_bayes":
        clf = MultinomialNB(alpha=params["alpha"])
        if weight_power > 0.0:
            fit_params["clf__sample_weight"] = sample_weights
    elif model_family == "complement_nb":
        clf = ComplementNB(alpha=params["alpha"], norm=params.get("norm", False))
        if weight_power > 0.0:
            fit_params["clf__sample_weight"] = sample_weights
    elif model_family == "logistic_regression":
        clf = LogisticRegression(
            max_iter=1500,
            C=params["C"],
            class_weight=cls_weights if weight_power > 0.0 else None,
            random_state=RANDOM_STATE,
        )
    elif model_family == "svm":
        base_svm = LinearSVC(
            C=params["C"],
            class_weight=cls_weights if weight_power > 0.0 else None,
            random_state=RANDOM_STATE,
        )
        clf = CalibratedClassifierCV(base_svm, cv=5, method="sigmoid")
    elif model_family == "vivekn_nb":
        clf = ViveknEnhancedNB(
            max_ngram=params["max_ngram"],
            alpha=params["alpha"],
            min_count=params.get("min_count", 2),
            top_k_fraction=params["top_k_fraction"],
            mirror_weight=params["mirror_weight"],
            weight_power=weight_power,
            use_class_prior=params.get("use_class_prior", True),
        )
        clf.fit(X_train, y_train_enc)
        val_preds = clf.predict(X_val)
        val_probs = clf.predict_proba(X_val)
        val_metrics = compute_classification_metrics(y_val_enc, val_preds, class_names, y_proba=val_probs)
        return clf, val_metrics
    else:
        raise ValueError(f"Unsupported model_family: {model_family}")

    pipe = Pipeline([("tfidf", tfidf), ("clf", clf)])
    pipe.fit(X_train, y_train_enc, **fit_params)

    val_preds = pipe.predict(X_val)
    val_probs = pipe.predict_proba(X_val)
    val_metrics = compute_classification_metrics(y_val_enc, val_preds, class_names, y_proba=val_probs)
    return pipe, val_metrics


def _tune_family(
    model_family: str,
    param_grid: List[Dict[str, Any]],
    X_train: List[str],
    y_train_enc: np.ndarray,
    X_val: List[str],
    y_val_enc: np.ndarray,
    class_names: List[str],
) -> Tuple[Pipeline, Dict[str, Any]]:
    best_pipe: Optional[Pipeline] = None
    best_metrics: Optional[Dict[str, Any]] = None
    best_params: Optional[Dict[str, Any]] = None
    trials = []

    for params in param_grid:
        pipe, metrics = _fit_and_score_trial(
            model_family, params, X_train, y_train_enc, X_val, y_val_enc, class_names
        )
        serializable = {
            k: (list(v) if isinstance(v, tuple) else v) for k, v in params.items()
        }
        trials.append({
            "params": serializable,
            "val_f1_macro": metrics["f1_macro"],
            "val_precision_macro": metrics["precision_macro"],
            "val_recall_macro": metrics["recall_macro"],
            "val_accuracy": metrics["accuracy"],
            "val_neutral_f1": metrics["per_class"]["neutral"]["f1_score"],
        })

        score_key = (metrics["f1_macro"], metrics["accuracy"])
        best_key = (best_metrics["f1_macro"], best_metrics["accuracy"]) if best_metrics else (-1.0, -1.0)
        if score_key > best_key:
            best_pipe = pipe
            best_metrics = metrics
            best_params = serializable

    assert best_pipe is not None and best_metrics is not None
    return best_pipe, {
        "best_params": best_params,
        "validation_metrics": best_metrics,
        "trials": trials,
    }


def train_and_save_models(
    sample_size: int = 30000,
    verbose: bool = True,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    splits: ThreeClassDatasetSplits = load_three_class_splits(
        sample_size=sample_size, random_state=RANDOM_STATE
    )

    # Fit LabelEncoder strictly on training labels (no data leakage)
    label_encoder = LabelEncoder()
    y_train_enc = label_encoder.fit_transform(splits.y_train)
    y_val_enc = label_encoder.transform(splits.y_val)
    y_test_enc = label_encoder.transform(splits.y_test)
    class_names = [str(c) for c in label_encoder.classes_]  # ['negative', 'neutral', 'positive']

    # Imbalance ratio reference from training split
    train_counts = {
        cls: int(np.sum(y_train_enc == idx)) for idx, cls in enumerate(class_names)
    }

    # Unbalanced baseline (to quantify the effect of imbalance handling)
    baseline_pipe, baseline_val_metrics = _fit_and_score_trial(
        "logistic_regression",
        {"ngram_range": (1, 2), "C": 1.0, "weight_power": 0.0, "min_df": 2},
        splits.X_train,
        y_train_enc,
        splits.X_val,
        y_val_enc,
        class_names,
    )

    vivekn_grid = [
        {"ngram_range": (1, 2), "max_ngram": 2, "alpha": 1.0, "top_k_fraction": 0.6, "mirror_weight": 0.25, "weight_power": 0.5},
        {"ngram_range": (1, 2), "max_ngram": 2, "alpha": 0.5, "top_k_fraction": 0.8, "mirror_weight": 0.25, "weight_power": 0.65},
        {"ngram_range": (1, 2), "max_ngram": 2, "alpha": 1.0, "top_k_fraction": 1.0, "mirror_weight": 0.0, "weight_power": 0.65},
    ]
    nb_grid = [
        {"ngram_range": (1, 2), "alpha": 0.5, "weight_power": 0.5},
        {"ngram_range": (1, 2), "alpha": 0.5, "weight_power": 0.75},
        {"ngram_range": (1, 2), "alpha": 1.0, "weight_power": 1.0},
    ]
    cnb_grid = [
        {"ngram_range": (1, 2), "alpha": 0.5, "norm": False, "weight_power": 0.0},
        {"ngram_range": (1, 2), "alpha": 1.0, "norm": False, "weight_power": 0.5},
        {"ngram_range": (1, 2), "alpha": 0.5, "norm": True, "weight_power": 0.5},
    ]
    lr_grid = [
        {"ngram_range": (1, 2), "C": 0.5, "weight_power": 0.65},
        {"ngram_range": (1, 2), "C": 1.0, "weight_power": 0.65},
        {"ngram_range": (1, 2), "C": 1.0, "weight_power": 1.0},
        {"ngram_range": (1, 2), "C": 2.0, "weight_power": 0.75},
    ]
    svm_grid = [
        {"ngram_range": (1, 2), "C": 0.25, "weight_power": 0.65},
        {"ngram_range": (1, 2), "C": 0.5, "weight_power": 0.65},
        {"ngram_range": (1, 2), "C": 0.5, "weight_power": 1.0},
    ]

    vivekn_pipe, vivekn_val = _tune_family("vivekn_nb", vivekn_grid, splits.X_train, y_train_enc, splits.X_val, y_val_enc, class_names)
    nb_pipe, nb_val = _tune_family("naive_bayes", nb_grid, splits.X_train, y_train_enc, splits.X_val, y_val_enc, class_names)
    cnb_pipe, cnb_val = _tune_family("complement_nb", cnb_grid, splits.X_train, y_train_enc, splits.X_val, y_val_enc, class_names)
    lr_pipe, lr_val = _tune_family("logistic_regression", lr_grid, splits.X_train, y_train_enc, splits.X_val, y_val_enc, class_names)
    svm_pipe, svm_val = _tune_family("svm", svm_grid, splits.X_train, y_train_enc, splits.X_val, y_val_enc, class_names)

    models: Dict[str, Any] = {
        "vivekn_nb": vivekn_pipe,
        "naive_bayes": nb_pipe,
        "complement_nb": cnb_pipe,
        "logistic_regression": lr_pipe,
        "svm": svm_pipe,
    }
    val_reports: Dict[str, Dict[str, Any]] = {
        "vivekn_nb": vivekn_val,
        "naive_bayes": nb_val,
        "complement_nb": cnb_val,
        "logistic_regression": lr_val,
        "svm": svm_val,
    }

    selected_model_name = max(
        val_reports.keys(),
        key=lambda m: (
            val_reports[m]["validation_metrics"]["f1_macro"],
            val_reports[m]["validation_metrics"]["accuracy"],
        ),
    )

    # Final single evaluation on untouched held-out Test split
    test_reports: Dict[str, Dict[str, Any]] = {}
    test_cache: Dict[str, Tuple[np.ndarray, np.ndarray]] = {}
    for name, mdl in models.items():
        preds = mdl.predict(splits.X_test)
        probs = mdl.predict_proba(splits.X_test)
        test_cache[name] = (preds, probs)
        test_reports[name] = compute_classification_metrics(
            y_test_enc, preds, class_names, y_proba=probs
        )

    base_test_preds = baseline_pipe.predict(splits.X_test)
    base_test_probs = baseline_pipe.predict_proba(splits.X_test)
    baseline_test_metrics = compute_classification_metrics(
        y_test_enc, base_test_preds, class_names, y_proba=base_test_probs
    )

    best_preds, best_probs = test_cache[selected_model_name]
    error_analysis = perform_error_analysis(
        texts=splits.X_test,
        y_true=y_test_enc,
        y_pred=best_preds,
        y_proba=best_probs,
        class_names=class_names,
        max_examples=12,
    )

    # Persist artifacts (remove stale binary-only artifacts if needed)
    for name, mdl in models.items():
        joblib.dump(mdl, MODELS_DIR / f"{name}.joblib")
    joblib.dump(models[selected_model_name], MODELS_DIR / "best_model.joblib")
    joblib.dump(label_encoder, MODELS_DIR / "label_encoder.joblib")
    tfidf_owner = (
        selected_model_name
        if selected_model_name in ("logistic_regression", "svm", "naive_bayes", "complement_nb")
        else "logistic_regression"
    )
    joblib.dump(models[tfidf_owner].named_steps["tfidf"], MODELS_DIR / "tfidf_vectorizer.joblib")

    trained_at = datetime.now(timezone.utc).isoformat()
    model_config = {
        "trained_at_utc": trained_at,
        "classification_mode": "three_class_with_aspect_mixed_override",
        "classes": class_names,
        "label_encoding": {cls: int(idx) for idx, cls in enumerate(class_names)},
        "selected_model": selected_model_name,
        "selection_criterion": "Validation Macro F1-score (tie-breaker: Validation Accuracy)",
        "imbalance_handling": {
            "strategy": "Smoothed inverse-frequency class/sample weighting (w_c = (N/(K*N_c))**power) + ComplementNB",
            "power_tuned_on_validation": True,
            "training_class_counts": train_counts,
            "baseline_unweighted_test_f1_macro": baseline_test_metrics["f1_macro"],
            "baseline_unweighted_neutral_recall": baseline_test_metrics["per_class"]["neutral"]["recall"],
        },
        "confidence_vs_calibrated_probability": {
            "calibrated_probability": "Posterior probability P(y=c|x) over {negative, neutral, positive} summing to 1.0 (Platt sigmoid calibration for SVM; multinomial softmax / Naive Bayes likelihoods), evaluated by Brier score & log-loss.",
            "confidence": "Decision certainty score reflecting top predicted class probability (max_c P(c|x)) paired with probability margin (p_1 - p_2), or aspect conflict certainty when Mixed aspects occur.",
        },
        "dataset": splits.metadata,
        "best_hyperparameters": {m: val_reports[m]["best_params"] for m in models},
        "artifacts": {
            "best_model": "best_model.joblib",
            "vivekn_nb": "vivekn_nb.joblib",
            "naive_bayes": "naive_bayes.joblib",
            "complement_nb": "complement_nb.joblib",
            "logistic_regression": "logistic_regression.joblib",
            "svm": "svm.joblib",
            "tfidf_vectorizer": "tfidf_vectorizer.joblib",
            "label_encoder": "label_encoder.joblib",
            "model_config": "model_config.json",
            "evaluation_results": "evaluation_results.json",
        },
    }

    evaluation_results = {
        "trained_at_utc": trained_at,
        "dataset": splits.metadata,
        "selected_model": selected_model_name,
        "unbalanced_baseline_reference": {
            "description": "Unweighted LogisticRegression(class_weight=None) on identical splits",
            "validation_metrics": baseline_val_metrics,
            "test_metrics": baseline_test_metrics,
        },
        "validation_experiments": val_reports,
        "test_evaluation": test_reports,
        "selected_model_error_analysis": error_analysis,
    }

    health_metrics = {
        name: {
            "val_accuracy": val_reports[name]["validation_metrics"]["accuracy"],
            "val_f1_macro": val_reports[name]["validation_metrics"]["f1_macro"],
            "test_accuracy": test_reports[name]["accuracy"],
            "test_precision_macro": test_reports[name]["precision_macro"],
            "test_recall_macro": test_reports[name]["recall_macro"],
            "test_f1_macro": test_reports[name]["f1_macro"],
            "neutral_test_f1": test_reports[name]["per_class"]["neutral"]["f1_score"],
            "training_samples": splits.metadata["splits"]["train"]["total"],
            "selected": name == selected_model_name,
        }
        for name in models
    }

    with open(MODELS_DIR / "model_config.json", "w", encoding="utf-8") as f:
        json.dump(model_config, f, indent=2)
    with open(MODELS_DIR / "evaluation_results.json", "w", encoding="utf-8") as f:
        json.dump(evaluation_results, f, indent=2)
    with open(MODELS_DIR / "metrics.json", "w", encoding="utf-8") as f:
        json.dump(health_metrics, f, indent=2)

    if verbose:
        print("=== InsightAI Three-Class Sentiment Benchmark ===")
        print(f"Dataset: {splits.metadata['source']}")
        print(f"Full Clean Corpus Distribution: {splits.metadata['clean_deduplicated_corpus']}")
        print(f"Train Split: {splits.metadata['splits']['train']}")
        print(f"Val   Split: {splits.metadata['splits']['validation']}")
        print(f"Test  Split: {splits.metadata['splits']['test']}")
        print("\nHeld-Out Test Comparison:")
        print(f"{'Model':<24} {'Acc':>7} {'PrecM':>7} {'RecM':>7} {'F1-M':>7} {'NeuF1':>7} {'LogLoss':>8} {'Brier':>7}")
        print(
            f" {'unbalanced_baseline':<23} "
            f"{baseline_test_metrics['accuracy']:>7.4f} "
            f"{baseline_test_metrics['precision_macro']:>7.4f} "
            f"{baseline_test_metrics['recall_macro']:>7.4f} "
            f"{baseline_test_metrics['f1_macro']:>7.4f} "
            f"{baseline_test_metrics['per_class']['neutral']['f1_score']:>7.4f} "
            f"{baseline_test_metrics['calibration']['log_loss']:>8.4f} "
            f"{baseline_test_metrics['calibration']['brier_score_multiclass']:>7.4f}"
        )
        for m in models:
            tm = test_reports[m]
            star = "*" if m == selected_model_name else " "
            print(
                f"{star}{m:<23} "
                f"{tm['accuracy']:>7.4f} "
                f"{tm['precision_macro']:>7.4f} "
                f"{tm['recall_macro']:>7.4f} "
                f"{tm['f1_macro']:>7.4f} "
                f"{tm['per_class']['neutral']['f1_score']:>7.4f} "
                f"{tm['calibration']['log_loss']:>8.4f} "
                f"{tm['calibration']['brier_score_multiclass']:>7.4f}"
            )
        sel = test_reports[selected_model_name]
        print(f"\nSelected Model (by Validation Macro F1): {selected_model_name}")
        print(f"3x3 Confusion Matrix {class_names}: {sel['confusion_matrix']['matrix']}")
        print(f"Per-Class Test Metrics: {sel['per_class']}")
        print(f"Error Breakdown: {error_analysis['error_type_breakdown']}")

    return models, health_metrics


def load_or_train_models(force_retrain: bool = False) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    model_names = ("vivekn_nb", "naive_bayes", "complement_nb", "logistic_regression", "svm")
    metrics_path = MODELS_DIR / "metrics.json"
    le_path = MODELS_DIR / "label_encoder.joblib"
    cfg_path = MODELS_DIR / "model_config.json"

    if (
        not force_retrain
        and all((MODELS_DIR / f"{m}.joblib").exists() for m in model_names)
        and metrics_path.exists()
        and le_path.exists()
        and cfg_path.exists()
    ):
        le = joblib.load(le_path)
        if list(str(c) for c in le.classes_) == ["negative", "neutral", "positive"]:
            models = {m: joblib.load(MODELS_DIR / f"{m}.joblib") for m in model_names}
            with open(metrics_path, "r", encoding="utf-8") as f:
                metrics = json.load(f)
            return models, metrics

    return train_and_save_models(verbose=False)


if __name__ == "__main__":
    train_and_save_models(verbose=True)
