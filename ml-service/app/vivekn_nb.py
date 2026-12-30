"""
Modern Python 3 Scikit-learn-compatible implementation of Vivek Narayanan's
Enhanced Naive Bayes sentiment classifier (https://github.com/vivekn/sentiment),
extended cleanly to support both binary and multi-class (Negative / Neutral / Positive)
classification.

Key mechanisms adapted without data leakage:
1. Negation-scoped binary n-gram presence features (`not_<word>`).
2. Training-only synthetic polarity negation mirroring between `negative` and `positive`
   (`pos[w]` <-> `neg[not_w]`), leaving `neutral` unmirrored.
3. Hapax legomena pruning (`count < min_count`).
4. One-vs-Rest Mutual Information (MI) feature ranking and top-k selection on training data.
5. Imbalance-aware smoothed class priors & Laplace-smoothed log-likelihoods.
"""
from collections import Counter
from typing import Dict, Iterable, List, Optional, Tuple
import math

import numpy as np
from sklearn.base import BaseEstimator, ClassifierMixin

from .preprocessing import extract_vivekn_ngrams


class ViveknEnhancedNB(BaseEstimator, ClassifierMixin):
    """
    Reproduces vivekn/sentiment's Enhanced Naive Bayes with multi-class and
    imbalance-handling extensions tuned strictly on Validation data.
    """

    def __init__(
        self,
        max_ngram: int = 2,
        alpha: float = 1.0,
        min_count: int = 2,
        top_k_fraction: float = 0.6,
        mirror_weight: float = 0.25,
        weight_power: float = 0.5,
        use_class_prior: bool = True,
        neg_label=0,
        neu_label=1,
        pos_label=2,
    ) -> None:
        self.max_ngram = max_ngram
        self.alpha = alpha
        self.min_count = min_count
        self.top_k_fraction = top_k_fraction
        self.mirror_weight = mirror_weight
        self.weight_power = weight_power
        self.use_class_prior = use_class_prior
        self.neg_label = neg_label
        self.neu_label = neu_label
        self.pos_label = pos_label

    @staticmethod
    def _mirror_feature(feat: str) -> str:
        """Map `word` -> `not_word` or `not_word` -> `word` for unigrams."""
        if " " in feat:
            return ""
        if feat.startswith("not_"):
            return feat[4:]
        return f"not_{feat}"

    @staticmethod
    def _binary_mi(c_t: int, not_c_t: int, n_c: int, n_total: int) -> float:
        if n_total <= 0:
            return 0.0
        n_other = max(0, n_total - n_c)
        t = float(c_t + not_c_t)
        nt = max(0.0, float(n_total) - t)

        def term(joint: float, f_marg: float, c_marg: float) -> float:
            if joint <= 0 or f_marg <= 0 or c_marg <= 0:
                return 0.0
            return (joint / n_total) * math.log((joint * n_total) / (f_marg * c_marg), 2)

        return (
            term(float(c_t), t, float(n_c))
            + term(float(not_c_t), t, float(n_other))
            + term(max(0.0, float(n_c - c_t)), nt, float(n_c))
            + term(max(0.0, float(n_other - not_c_t)), nt, float(n_other))
        )

    def fit(self, X: Iterable[str], y: Iterable) -> "ViveknEnhancedNB":
        texts = list(X)
        labels = np.asarray(list(y))
        unique_classes = np.unique(labels)
        if len(unique_classes) < 2:
            raise ValueError(f"ViveknEnhancedNB requires >=2 classes; got {unique_classes}")

        self.classes_ = np.sort(unique_classes)
        class_list = list(self.classes_)

        # Identify negative & positive indices for polarity mirroring if present
        neg_cls = self.neg_label if self.neg_label in class_list else class_list[0]
        pos_cls = self.pos_label if self.pos_label in class_list else class_list[-1]

        class_counts: Dict[Any, Counter] = {c: Counter() for c in class_list}
        doc_freq: Dict[Any, Counter] = {c: Counter() for c in class_list}
        class_docs: Dict[Any, int] = {c: 0 for c in class_list}

        # Compute smoothed inverse-frequency sample weights strictly from training labels
        n_total_docs = len(labels)
        n_classes = len(class_list)
        raw_doc_totals = {c: int(np.sum(labels == c)) for c in class_list}
        sample_w_map = {
            c: ((n_total_docs / (n_classes * max(1, raw_doc_totals[c]))) ** self.weight_power)
            if self.weight_power > 0
            else 1.0
            for c in class_list
        }

        for text, lbl in zip(texts, labels):
            class_docs[lbl] += 1
            w = sample_w_map[lbl]
            feats = set(extract_vivekn_ngrams(text, max_ngram=self.max_ngram))
            for f in feats:
                class_counts[lbl][f] += w
                doc_freq[lbl][f] += 1
                if self.mirror_weight > 0 and lbl in (pos_cls, neg_cls) and pos_cls != neg_cls:
                    mir = self._mirror_feature(f)
                    if mir:
                        opp = neg_cls if lbl == pos_cls else pos_cls
                        class_counts[opp][mir] += w * self.mirror_weight

        # Hapax pruning across all classes
        all_feats = set()
        for c in class_list:
            all_feats.update(class_counts[c].keys())

        pruned_feats = [
            f
            for f in all_feats
            if sum(doc_freq[c].get(f, 0) for c in class_list) >= self.min_count
        ]
        if not pruned_feats:
            pruned_feats = list(all_feats)

        # Rank retained features by max one-vs-rest Mutual Information on training split
        mi_scored: List[Tuple[str, float]] = []
        for f in pruned_feats:
            tot_f_docs = sum(doc_freq[c].get(f, 0) for c in class_list)
            best_mi = max(
                self._binary_mi(
                    doc_freq[c].get(f, 0),
                    tot_f_docs - doc_freq[c].get(f, 0),
                    class_docs[c],
                    n_total_docs,
                )
                for c in class_list
            )
            mi_scored.append((f, best_mi))

        mi_scored.sort(key=lambda item: item[1], reverse=True)
        keep_n = max(1, int(round(len(mi_scored) * min(1.0, max(0.05, self.top_k_fraction)))))
        self.vocab_: Dict[str, float] = {f: mi for f, mi in mi_scored[:keep_n]}
        self.vocab_size_ = max(1, len(self.vocab_))

        self.log_prior_: Dict[Any, float] = {}
        self.log_prob_: Dict[Any, Dict[str, float]] = {}

        weighted_totals = {
            c: float(sum(class_counts[c].get(f, 0.0) for f in self.vocab_))
            for c in class_list
        }
        prior_denom = sum(max(1, class_docs[c]) * sample_w_map[c] for c in class_list) or 1.0

        for c in class_list:
            if self.use_class_prior:
                self.log_prior_[c] = math.log((max(1, class_docs[c]) * sample_w_map[c]) / prior_denom)
            else:
                self.log_prior_[c] = 0.0
            denom = weighted_totals[c] + self.alpha * self.vocab_size_
            self.log_prob_[c] = {
                f: math.log((class_counts[c].get(f, 0.0) + self.alpha) / denom)
                for f in self.vocab_
            }

        return self

    def _score_document(self, text: str) -> List[float]:
        feats = set(extract_vivekn_ngrams(text, max_ngram=self.max_ngram))
        scores = []
        for c in self.classes_:
            s = self.log_prior_[c]
            lp = self.log_prob_[c]
            for f in feats:
                if f in lp:
                    s += lp[f]
            scores.append(s)
        return scores

    def predict_proba(self, X: Iterable[str]) -> np.ndarray:
        probs = []
        for text in X:
            scores = self._score_document(text)
            m = max(scores)
            exps = [math.exp(s - m) for s in scores]
            z = sum(exps) or 1.0
            probs.append([e / z for e in exps])
        return np.asarray(probs, dtype=float)

    def predict(self, X: Iterable[str]) -> np.ndarray:
        proba = self.predict_proba(X)
        idx = np.argmax(proba, axis=1)
        return self.classes_[idx]
