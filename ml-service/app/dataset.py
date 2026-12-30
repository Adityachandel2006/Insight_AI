"""
Three-class (Positive / Negative / Neutral) customer review dataset loader.

Uses `sealuzh/app_reviews` (real Google Play mobile/software product reviews
with genuine 1-5 star ratings):
  - 1-2 stars -> negative
  - 3 stars   -> neutral
  - 4-5 stars -> positive

Preserves the natural real-world class imbalance (~68% positive, ~23% negative,
~9% neutral) across stratified Train / Validation / Test splits with exact
deduplication so no text leaks across splits.
"""
from dataclasses import dataclass
import json
from pathlib import Path
from typing import Dict, List
import urllib.request

import numpy as np
import pandas as pd
from sklearn.model_selection import StratifiedShuffleSplit

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
PARQUET_PATH = DATA_DIR / "app_reviews.parquet"
PARQUET_API_URL = "https://datasets-server.huggingface.co/parquet?dataset=sealuzh/app_reviews"
LABEL_ORDER = ["negative", "neutral", "positive"]


@dataclass
class ThreeClassDatasetSplits:
    X_train: List[str]
    y_train: List[str]
    X_val: List[str]
    y_val: List[str]
    X_test: List[str]
    y_test: List[str]
    metadata: Dict


def _ensure_parquet() -> Path:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if PARQUET_PATH.exists():
        return PARQUET_PATH

    req = urllib.request.Request(PARQUET_API_URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        info = json.loads(resp.read().decode("utf-8"))
    pq_url = info["parquet_files"][0]["url"]
    urllib.request.urlretrieve(pq_url, PARQUET_PATH)
    return PARQUET_PATH


def _counts_summary(labels: List[str]) -> Dict:
    total = len(labels)
    counts = {cls: int(sum(1 for y in labels if y == cls)) for cls in LABEL_ORDER}
    proportions = {
        cls: round(counts[cls] / max(1, total), 4) for cls in LABEL_ORDER
    }
    non_zero = [v for v in counts.values() if v > 0]
    imbalance_ratio = round(max(non_zero) / min(non_zero), 2) if non_zero else 1.0
    return {
        "total": total,
        "counts": counts,
        "proportions": proportions,
        "imbalance_ratio_max_to_min": imbalance_ratio,
    }


def load_three_class_splits(
    sample_size: int = 30000,
    random_state: int = 42,
) -> ThreeClassDatasetSplits:
    """
    Load clean, deduplicated 3-class customer reviews and build stratified
    60% Train / 20% Validation / 20% Test splits.
    """
    pq_path = _ensure_parquet()
    df = pd.read_parquet(pq_path)
    raw_total = int(len(df))
    raw_star_counts = {int(k): int(v) for k, v in df["star"].value_counts().sort_index().items()}

    df["review_clean"] = df["review"].astype(str).str.replace(r"\s+", " ", regex=True).str.strip()
    df = df[df["review_clean"].str.len() >= 15].copy()
    ascii_mask = df["review_clean"].map(
        lambda s: (sum(ord(c) < 128 for c in s) / max(1, len(s))) > 0.95
    )
    df = df[ascii_mask].copy()
    df["dedup_key"] = df["review_clean"].str.lower()
    df = df.drop_duplicates(subset=["dedup_key"]).copy()

    df["sentiment"] = df["star"].map(
        lambda s: "negative" if int(s) <= 2 else ("neutral" if int(s) == 3 else "positive")
    )
    full_clean_summary = _counts_summary(df["sentiment"].tolist())

    if sample_size and sample_size < len(df):
        sampler = StratifiedShuffleSplit(
            n_splits=1, train_size=sample_size, random_state=random_state
        )
        sub_idx, _ = next(sampler.split(df["review_clean"], df["sentiment"]))
        df_work = df.iloc[sub_idx].reset_index(drop=True)
    else:
        df_work = df.reset_index(drop=True)

    texts = df_work["review_clean"].to_numpy(dtype=object)
    labels = df_work["sentiment"].to_numpy(dtype=object)

    # 80% train+val, 20% untouched test
    outer = StratifiedShuffleSplit(n_splits=1, test_size=0.20, random_state=random_state)
    tv_idx, test_idx = next(outer.split(texts, labels))
    X_tv, y_tv = texts[tv_idx], labels[tv_idx]
    X_test, y_test = texts[test_idx].tolist(), labels[test_idx].tolist()

    # Split remaining 80% into 75% train (60% overall) and 25% val (20% overall)
    inner = StratifiedShuffleSplit(n_splits=1, test_size=0.25, random_state=random_state)
    tr_idx, val_idx = next(inner.split(X_tv, y_tv))
    X_train, y_train = X_tv[tr_idx].tolist(), y_tv[tr_idx].tolist()
    X_val, y_val = X_tv[val_idx].tolist(), y_tv[val_idx].tolist()

    # Guard against any cross-split text overlap
    train_set = {t.lower() for t in X_train}
    val_set = {t.lower() for t in X_val}
    test_set = {t.lower() for t in X_test}
    assert not (train_set & val_set), "Train/Validation text overlap detected"
    assert not (train_set & test_set), "Train/Test text overlap detected"
    assert not (val_set & test_set), "Validation/Test text overlap detected"

    metadata = {
        "source": "Hugging Face sealuzh/app_reviews (Real Customer App/Software Product Reviews)",
        "label_mapping": {
            "1-2 stars": "negative",
            "3 stars": "neutral",
            "4-5 stars": "positive",
        },
        "split_method": "Deduplicated StratifiedShuffleSplit (60% Train / 20% Validation / 20% Test)",
        "random_state": random_state,
        "raw_corpus_rows": raw_total,
        "raw_star_distribution": raw_star_counts,
        "clean_deduplicated_corpus": full_clean_summary,
        "working_sample_size": len(texts),
        "splits": {
            "train": _counts_summary(y_train),
            "validation": _counts_summary(y_val),
            "test": _counts_summary(y_test),
        },
    }

    return ThreeClassDatasetSplits(
        X_train=X_train,
        y_train=y_train,
        X_val=X_val,
        y_val=y_val,
        X_test=X_test,
        y_test=y_test,
        metadata=metadata,
    )
