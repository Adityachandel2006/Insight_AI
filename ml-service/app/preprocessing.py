"""
Text preprocessing utilities for InsightAI.

Implements lowercase normalization, whitespace cleanup, elongation collapsing,
emoji/emoticon sentiment tokenization, careful punctuation handling, and
exact word-boundary negation scoping inspired by vivekn/sentiment.
"""
import html
import re
from typing import List, Tuple

NEGATION_WORDS = frozenset({
    "not",
    "no",
    "never",
    "neither",
    "nor",
    "hardly",
    "barely",
    "scarcely",
    "cannot",
    "can't",
    "won't",
    "don't",
    "doesn't",
    "didn't",
    "isn't",
    "aren't",
    "wasn't",
    "weren't",
    "haven't",
    "hasn't",
    "hadn't",
    "wouldn't",
    "shouldn't",
    "couldn't",
    "mustn't",
    "needn't",
    "without",
})

# Stopwords that omit negation cues, contrast words, and degree modifiers
SAFE_STOPWORDS = frozenset({
    "a", "an", "and", "are", "as", "at", "be", "been", "being", "by",
    "for", "from", "had", "has", "have", "he", "her", "hers", "him", "his",
    "i", "in", "into", "is", "it", "its", "itself", "me", "my", "myself",
    "of", "on", "or", "our", "ours", "she", "that", "the", "their", "theirs",
    "them", "themselves", "then", "there", "these", "they", "this", "those",
    "to", "us", "was", "we", "were", "what", "which", "who", "whom", "with",
    "you", "your", "yours",
})

CONTRAST_WORDS = frozenset({"but", "however", "although", "though", "yet"})
CLAUSE_BOUNDARY_RE = re.compile(r"[?.!,;:]")
ELONGATION_RE = re.compile(r"([a-z])\1{2,}")
SPACED_CONTRACTION_RE = re.compile(r"\b([a-z]+)\s+'\s*(t|s|re|ve|ll|d|m)\b", re.IGNORECASE)
SPACED_NT_RE = re.compile(r"\b([a-z]+)\s+n\s*'\s*t\b", re.IGNORECASE)
TOKEN_RE = re.compile(r"[a-zA-Z0-9_']+[?.!,;:]*")

POSITIVE_EMOJI_RE = re.compile(
    r"(?:[\U0001F600-\U0001F606\U0001F60A\U0001F60D\U0001F60E\U0001F618\U0001F929\U0001F970\U0001F44D\U0001F44F\U0001F525\U0001F389\U0001F4AF\U00002764\U00002B50\U0001F31F\U0001F44C\U00002705]|:\)+|:-\)+|:D|:-D|<3)"
)
NEGATIVE_EMOJI_RE = re.compile(
    r"(?:[\U0001F61E\U0001F61F\U0001F620\U0001F621\U0001F622\U0001F62D\U0001F624\U0001F92C\U0001F44E\U0001F494\U0001F4A9\U0000274C\U0001F6AB]|:\(+|:-\(+|D:|:'\()"
)
NEUTRAL_EMOJI_RE = re.compile(
    r"(?:[\U0001F610\U0001F611\U0001F914\U0001F937]|:\||:-\|)"
)


def _replace_emojis(text: str) -> str:
    """Convert sentiment emojis and ASCII emoticons into explicit sentiment tokens."""
    text = POSITIVE_EMOJI_RE.sub(" emoji_positive ", text)
    text = NEGATIVE_EMOJI_RE.sub(" emoji_negative ", text)
    text = NEUTRAL_EMOJI_RE.sub(" emoji_neutral ", text)
    return text


def clean_text(text: str) -> str:
    """Normalize HTML entities, URLs, emojis, contractions, and whitespace."""
    raw = html.unescape(text or "")
    raw = re.sub(r"https?://\S+|www\.\S+", " ", raw)
    raw = re.sub(r"<[^>]+>", " ", raw)
    raw = _replace_emojis(raw)
    # Normalize NLTK/Penn-style spaced contractions (e.g., "does n ' t" -> "doesn't")
    raw = SPACED_NT_RE.sub(r"\1n't", raw)
    raw = SPACED_CONTRACTION_RE.sub(r"\1'\2", raw)
    raw = raw.replace("’", "'").replace("`", "'")
    return re.sub(r"\s+", " ", raw).strip()


def emotion_preprocessor(text: str) -> str:
    """Clean lowercase preprocessor stored in a non-__main__ module for safe joblib loading."""
    return clean_text(text).lower()


def normalize_token(word: str) -> str:
    """Collapse repeated characters beyond 2 letters while keeping standard English spelling."""
    if not word:
        return ""
    if word.startswith("emoji_"):
        return word
    return ELONGATION_RE.sub(r"\1\1", word)


def negate_sequence(text: str) -> Tuple[List[str], List[str]]:
    """
    Negation-scoped preprocessing inspired by vivekn/sentiment (arXiv:1305.6143),
    improved with exact token/suffix matching instead of substring matching so
    words like 'know' or 'innovation' are never misclassified as negation triggers.

    Returns (all_tokens, negated_tokens_only).
    """
    cleaned = clean_text(text).lower()
    raw_tokens = TOKEN_RE.findall(cleaned)
    result: List[str] = []
    negated_only: List[str] = []
    negation_active = False

    for token in raw_tokens:
        has_punct = bool(CLAUSE_BOUNDARY_RE.search(token))
        word = CLAUSE_BOUNDARY_RE.sub("", token).strip("'")
        word = normalize_token(word)
        if not word:
            if has_punct:
                negation_active = False
            continue

        if word in CONTRAST_WORDS:
            negation_active = False

        if negation_active and word not in NEGATION_WORDS:
            neg_tok = f"not_{word}"
            result.append(neg_tok)
            negated_only.append(neg_tok)
        else:
            result.append(word)

        if word in NEGATION_WORDS or word.endswith("n't"):
            negation_active = not negation_active

        if has_punct:
            negation_active = False

    return result, negated_only


def negation_preprocessor(text: str) -> str:
    """String preprocessor used directly inside Scikit-learn vectorizers."""
    tokens, _ = negate_sequence(text)
    filtered = [t for t in tokens if t not in SAFE_STOPWORDS]
    return " ".join(filtered) if filtered else " ".join(tokens)


def extract_vivekn_ngrams(
    text: str,
    max_ngram: int = 3,
    drop_safe_stopwords_for_unigrams: bool = False,
) -> List[str]:
    """
    Extract negation-scoped unigrams, bigrams, and trigrams matching the
    feature representation of vivekn/sentiment's info.py.
    """
    tokens, _ = negate_sequence(text)
    if drop_safe_stopwords_for_unigrams:
        tokens = [t for t in tokens if t not in SAFE_STOPWORDS]

    features: List[str] = list(tokens)
    if max_ngram >= 2 and len(tokens) >= 2:
        features.extend(f"{tokens[i]} {tokens[i + 1]}" for i in range(len(tokens) - 1))
    if max_ngram >= 3 and len(tokens) >= 3:
        features.extend(
            f"{tokens[i]} {tokens[i + 1]} {tokens[i + 2]}" for i in range(len(tokens) - 2)
        )
    return features
