"""
Independent Aspect-Based Sentiment Analysis (ABSA) Module for InsightAI.

Architecture:
1. `extract_aspect_spans(text)` splits reviews into clauses carefully (only
   splitting on `and` when the right side introduces an independent clause or
   evaluation cue) and extracts catalog aspects alongside exact supporting text.
2. `classify_aspect_span(clause, aspect, ...)` evaluates ONLY the isolated
   clause span (with local negation scoping, neutral qualifiers, and domain cues)
   so sentiment never leaks from one product aspect to another.
3. `AspectSentimentAnalyzer` exposes a clean standalone object-oriented API and
   explicitly handles both multiple aspects in one sentence and missing aspects.
"""
import importlib.util
import os
import re
from typing import Any, Callable, Dict, List, Optional

from nltk.sentiment.vader import SentimentIntensityAnalyzer

from .preprocessing import NEGATION_WORDS, clean_text, negate_sequence

ASPECT_CATALOG: Dict[str, List[str]] = {
    "Battery": [
        "battery", "charge", "charger", "charging", "backup", "power",
        "drain", "drains", "draining", "endurance", "standby",
    ],
    "Camera": [
        "camera", "photo", "photos", "picture", "pictures", "lens", "video",
        "selfie", "zoom", "shutter", "autofocus", "portrait",
    ],
    "Price": [
        "price", "priced", "pricing", "cost", "costs", "expensive", "cheap",
        "affordable", "overpriced", "value", "billing", "invoice", "fee",
        "fees", "overcharged", "refund",
    ],
    "Display": [
        "screen", "display", "oled", "amoled", "brightness", "refresh",
        "120hz", "resolution", "panel", "flickers",
    ],
    "Performance": [
        "speed", "fast", "slow", "lag", "laggy", "sluggish", "crash",
        "crashes", "crashing", "freeze", "freezes", "latency", "performance",
        "smooth", "responsive", "overheats",
    ],
    "Delivery": [
        "delivery", "shipping", "shipped", "arrived", "package", "packaging",
        "box", "courier", "late", "delay", "delayed",
    ],
    "Customer Service": [
        "customer service", "customer support", "support", "service", "agent",
        "ticket", "reply", "replied", "response", "help", "chat", "staff", "care",
    ],
    "Product Quality": [
        "product quality", "build quality", "quality", "build", "craftsmanship",
        "durable", "durability", "plastic", "aluminum", "metal", "scratch",
        "scratches", "sturdy", "flimsy", "chassis", "defective",
    ],
    "Audio": [
        "sound", "audio", "speaker", "speakers", "microphone", "anc", "noise",
    ],
    "UI & Usability": [
        "ui", "ux", "interface", "dashboard", "app", "design", "navigation",
        "checkout", "onboarding", "setup", "intuitive", "workflow",
    ],
}

STRONG_CLAUSE_SPLIT_RE = re.compile(
    r"\s*(?:[.;!?]+|,|\b(?:but|however|although|though|yet|while|whereas)\b)\s*",
    re.IGNORECASE,
)
AND_SPLIT_RE = re.compile(r"\s+\band\b\s+", re.IGNORECASE)

CLAUSE_HEAD_VERBS = frozenset({
    "is", "are", "was", "were", "feels", "looks", "works", "worked",
    "lasts", "lasted", "drains", "drained", "focuses", "arrived", "took",
    "replied", "responded", "crashes", "freezes", "lags", "overheats",
    "has", "have", "had", "does", "did", "won't", "doesn't", "didn't",
})

STRONG_POSITIVE_CUES = frozenset({
    "excellent", "amazing", "awesome", "love", "loved", "outstanding", "great",
    "fantastic", "wonderful", "best", "superb", "brilliant", "crisp", "sharp",
    "seamless", "seamlessly", "intuitive", "effortless", "helpful", "fast",
    "smooth", "premium", "reliable", "vibrant", "impressive", "delighted",
    "sturdy", "affordable", "prompt", "early", "quick", "bright", "solid",
})

STRONG_NEGATIVE_CUES = frozenset({
    "poor", "bad", "terrible", "awful", "horrible", "worst", "drain", "drains",
    "draining", "overheat", "overheats", "sluggish", "lag", "laggy", "freeze",
    "freezes", "crash", "crashes", "crashing", "broken", "flimsy", "blurry",
    "overpriced", "overcharged", "double-charged", "delayed", "late", "missing",
    "steep", "unhelpful", "rude", "buggy", "frustrating", "disappointed",
    "disappointing", "defective", "scratches", "scratched", "slow", "weak",
})

NEUTRAL_QUALIFIERS = frozenset({
    "reasonably", "fairly", "average", "decent", "okay", "ok", "standard",
    "fine", "adequate", "acceptable", "moderate", "comparable", "typical",
    "ordinary", "normal",
})

IMPROVEMENT_PLAYBOOK = {
    "Battery": "Investigate background power consumption, standby drain, and thermal throttling; publish battery-saving firmware optimizations.",
    "Camera": "Tune low-light exposure, autofocus speed, and post-processing sharpness via camera firmware updates.",
    "Price": "Clarify tier pricing, eliminate unexpected fees/billing friction, and highlight value-per-feature comparisons.",
    "Display": "Calibrate display brightness curves, color accuracy, and panel flicker behavior.",
    "Performance": "Profile high-latency paths, resolve crash/freeze stack traces, and optimize heavy operations on mobile/web.",
    "Delivery": "Audit carrier SLAs, reinforce protective packaging, and provide proactive real-time tracking updates.",
    "Customer Service": "Reduce first-response SLA, route high-urgency tickets directly to specialists, and expand self-serve troubleshooting.",
    "Product Quality": "Upgrade material durability, surface scratch resistance, and pre-shipment hardware QA checks.",
    "Audio": "Calibrate microphone noise suppression, speaker tuning, and Bluetooth stability.",
    "UI & Usability": "Simplify multi-step flows (such as checkout/onboarding) and fix state-reset bugs reported by users.",
}


def is_transformer_available() -> bool:
    return (
        os.getenv("ENABLE_TRANSFORMER_ABSA", "false").lower() == "true"
        and importlib.util.find_spec("transformers") is not None
    )


def _should_split_on_and(right_side: str) -> bool:
    """
    Split `<left> and <right>` only when `<right>` looks like its own clause
    (contains an aspect + verb, or an independent sentiment/negation cue).
    Keeps noun phrases like "Great camera and display" intact so shared
    modifiers apply to both aspects.
    """
    tokens = set(re.findall(r"[a-zA-Z0-9']+", right_side.lower()))
    has_cue = bool(
        tokens & (STRONG_POSITIVE_CUES | STRONG_NEGATIVE_CUES | NEUTRAL_QUALIFIERS | NEGATION_WORDS | CLAUSE_HEAD_VERBS)
    )
    return has_cue


def _split_clauses_smart(cleaned: str) -> List[str]:
    primary_parts = [c.strip() for c in STRONG_CLAUSE_SPLIT_RE.split(cleaned) if len(c.strip()) >= 2]
    clauses: List[str] = []
    for part in primary_parts:
        pieces = [p.strip() for p in AND_SPLIT_RE.split(part) if len(p.strip()) >= 2]
        if len(pieces) <= 1:
            clauses.append(part)
            continue

        merged = [pieces[0]]
        for nxt in pieces[1:]:
            if _should_split_on_and(nxt) and _should_split_on_and(merged[-1]):
                merged.append(nxt)
            elif _should_split_on_and(nxt) and len(merged[-1].split()) >= 2:
                # Check if merged[-1] has its own predicate or sentiment cue
                prev_toks = set(re.findall(r"[a-zA-Z0-9']+", merged[-1].lower()))
                if prev_toks & (STRONG_POSITIVE_CUES | STRONG_NEGATIVE_CUES | CLAUSE_HEAD_VERBS):
                    merged.append(nxt)
                else:
                    merged[-1] = f"{merged[-1]} and {nxt}"
            else:
                merged[-1] = f"{merged[-1]} and {nxt}"
        clauses.extend(merged)
    return clauses


def _match_aspect_keywords(clause_lower: str) -> Dict[str, List[str]]:
    """Return {aspect_name: [matched_keywords...]} found inside `clause_lower`."""
    # Prevent "drains fast" / "runs out fast" battery complaints from falsely matching Performance
    normalized_for_match = re.sub(
        r"\bdrains?\s+(?:(?:very|so|too|really|super|extremely)\s+)?fast\b",
        "drains quickly",
        clause_lower,
    )
    words = set(re.findall(r"[a-zA-Z0-9']+", normalized_for_match))
    hits: Dict[str, List[str]] = {}
    for aspect, keywords in ASPECT_CATALOG.items():
        matched = []
        for kw in keywords:
            if " " in kw:
                if kw in normalized_for_match:
                    matched.append(kw)
            elif kw in words:
                matched.append(kw)
        if matched:
            hits[aspect] = matched
    return hits


def extract_aspect_spans(text: str) -> Dict[str, Any]:
    """
    Extract product aspects and their supporting clause spans without assigning
    sentiment polarity yet. Correctly detects multiple aspects in one sentence
    as well as unmentioned/missing aspects.
    """
    cleaned = clean_text(text)
    clauses = _split_clauses_smart(cleaned)
    if not clauses and cleaned:
        clauses = [cleaned]

    extracted: List[Dict[str, Any]] = []
    mentioned_aspects = set()

    for clause in clauses:
        aspect_hits = _match_aspect_keywords(clause.lower())
        for aspect, kws in aspect_hits.items():
            mentioned_aspects.add(aspect)
            extracted.append({
                "aspect": aspect,
                "mention": clause,
                "supportingText": clause,
                "matchedKeywords": kws[:5],
            })

    missing = [asp for asp in ASPECT_CATALOG if asp not in mentioned_aspects]
    return {
        "clauses": clauses,
        "extracted": extracted,
        "mentioned_aspects": sorted(mentioned_aspects),
        "absent_aspects": missing,
        "missing_aspects": missing,
    }


def classify_aspect_span(
    clause: str,
    aspect: str,
    vader: SentimentIntensityAnalyzer,
    ml_predict_fn: Optional[Callable[[str, str], Dict[str, Any]]] = None,
    matched_keywords: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Score ONLY an isolated clause for a single aspect so overall review tone
    or opposite aspects cannot contaminate it.
    """
    clause_norm = re.sub(
        r"\bdrains?\s+(?:(?:very|so|too|really|super|extremely)\s+)?fast\b",
        "drains quickly",
        clause.lower(),
    )
    words = set(re.findall(r"[a-zA-Z0-9'-]+", clause_norm))
    _, neg_tokens = negate_sequence(clause_norm)
    has_negation = len(neg_tokens) > 0

    has_neutral_qualifier = bool(words & NEUTRAL_QUALIFIERS)
    has_strong_pos = bool(words & STRONG_POSITIVE_CUES)
    has_strong_neg = bool(words & STRONG_NEGATIVE_CUES)

    if has_neutral_qualifier and not has_strong_pos and not has_strong_neg and not has_negation:
        return {
            "aspect": aspect,
            "sentiment": "Neutral",
            "confidence": 0.84,
            "score": 0.0,
            "mention": clause,
            "supportingText": clause,
            "matchedKeywords": matched_keywords or [],
            "method": "clause-rules+3class-ml",
        }

    vs = vader.polarity_scores(clause_norm)
    ml_delta = 0.0
    if ml_predict_fn is not None:
        probs = ml_predict_fn(clause, "ensemble")["calibrated"]
        ml_delta = probs["positive"] - probs["negative"]

    # Invert lexicon polarity when negation is active in the clause (e.g. "never replied", "not fast")
    lex_adj = 0.0
    if not has_negation:
        lex_adj += 0.42 * len(words & STRONG_POSITIVE_CUES)
        lex_adj -= 0.46 * len(words & STRONG_NEGATIVE_CUES)
    else:
        lex_adj -= 0.36 * len(words & STRONG_POSITIVE_CUES)
        lex_adj += 0.22 * len(words & STRONG_NEGATIVE_CUES)
        # Negated neutral action verbs in support/product clauses (e.g. "never replied", "did not respond")
        if words & {"replied", "responded", "respond", "reply", "helped", "help", "work", "worked", "last", "delivered", "arrived"}:
            lex_adj -= 0.40

    combined = 0.35 * vs["compound"] + 0.20 * ml_delta + 0.55 * lex_adj

    if combined >= 0.15:
        sentiment = "Positive"
    elif combined <= -0.15:
        sentiment = "Negative"
    else:
        sentiment = "Neutral"

    confidence = round(min(0.97, max(0.58, 0.64 + min(1.0, abs(combined)) * 0.32)), 4)

    return {
        "aspect": aspect,
        "sentiment": sentiment,
        "confidence": confidence,
        "score": round(float(combined), 4),
        "mention": clause,
        "supportingText": clause,
        "matchedKeywords": matched_keywords or [],
        "method": "clause-rules+3class-ml",
    }


def generate_aspect_suggestions(negative_aspects: List[str]) -> List[Dict[str, str]]:
    suggestions = []
    seen = set()
    for asp in negative_aspects:
        if asp in seen:
            continue
        seen.add(asp)
        suggestions.append({
            "aspect": asp,
            "suggestion": IMPROVEMENT_PLAYBOOK.get(
                asp,
                f"Review recent negative customer mentions for {asp} and prioritize root-cause fixes.",
            ),
        })
    return suggestions


class AspectSentimentAnalyzer:
    """
    Standalone Aspect-Based Sentiment Analysis module usable independently of
    overall document sentiment classification.
    """

    def __init__(self, ml_predict_fn: Optional[Callable[[str, str], Dict[str, Any]]] = None) -> None:
        self.vader = SentimentIntensityAnalyzer()
        self.ml_predict_fn = ml_predict_fn

    def analyze(self, text: str, include_absent: bool = True, mode: str = "baseline") -> Dict[str, Any]:
        cleaned = clean_text(text)
        if not cleaned:
            raise ValueError("Review text cannot be empty.")

        extraction = extract_aspect_spans(cleaned)
        aspects: List[Dict[str, Any]] = []
        seen = set()

        for span in extraction["extracted"]:
            asp_name = span["aspect"]
            if asp_name in seen:
                # Merge multiple supporting clauses mentioning the same aspect if needed
                continue
            seen.add(asp_name)
            classified = classify_aspect_span(
                clause=span["supportingText"],
                aspect=asp_name,
                vader=self.vader,
                ml_predict_fn=self.ml_predict_fn,
                matched_keywords=span.get("matchedKeywords", []),
            )
            aspects.append(classified)

        negative_aspects = [a["aspect"] for a in aspects if a["sentiment"] == "Negative"]
        missing = extraction["missing_aspects"] if include_absent else []

        return {
            "originalText": cleaned,
            "mode": mode,
            "transformerAvailable": is_transformer_available(),
            "hasAspects": len(aspects) > 0,
            "multiAspectCount": len(aspects),
            "aspects": aspects,
            "missingAspects": missing,
            "absentAspects": missing,
            "improvementSuggestions": generate_aspect_suggestions(negative_aspects),
        }
