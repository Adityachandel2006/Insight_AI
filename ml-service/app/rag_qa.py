"""
Retrieval-Augmented Generation (RAG) Engine for "Ask Your Reviews".

Combines TF-IDF cosine retrieval over the user's scoped reviews with exact
MongoDB-computed sentiment & aspect counts so answers never invent numbers,
explicitly report insufficient evidence, resolve follow-up context across
turns, and attach verifiable verbatim source reviews.
"""
import re
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

from .absa import ASPECT_CATALOG, IMPROVEMENT_PLAYBOOK
from .preprocessing import SAFE_STOPWORDS

STOPWORDS_LIST = list(SAFE_STOPWORDS)

ASPECT_HINTS: Dict[str, Tuple[str, ...]] = {
    asp: tuple(kws) + (asp.lower(),) for asp, kws in ASPECT_CATALOG.items()
}


def _detect_intent(question_lower: str) -> str:
    if any(k in question_lower for k in ("compare", "comparison", "vs", "versus", "positive and negative", "pros and cons")):
        return "compare"
    if any(k in question_lower for k in ("improve", "improvement", "prioritize", "priority", "fix", "recommend", "action")):
        return "improvements"
    if any(k in question_lower for k in ("why", "unhappy", "upset", "frustrated", "angry", "disappointed", "dissatisfied")):
        return "why_unhappy"
    if any(k in question_lower for k in ("top three", "top 3", "top issues", "main issues", "biggest problems", "complaints", "complain", "negative", "problem", "issue")):
        return "complaints"
    if any(k in question_lower for k in ("like most", "love", "appreciate", "praise", "strength", "best", "positive", "happy")):
        return "praise"
    return "general"


def _detect_aspect_focus(question_lower: str) -> Optional[str]:
    for aspect, keywords in ASPECT_HINTS.items():
        if aspect.lower() in question_lower:
            return aspect
        for kw in keywords:
            if re.search(rf"\b{re.escape(kw)}\b", question_lower):
                return aspect
    return None


def _is_followup_reference(question_lower: str) -> bool:
    return bool(
        re.search(
            r"\b(it|that|those|them|this issue|second issue|top issue|more about|elaborate|examples?|why|what about)\b",
            question_lower,
        )
    )


def _resolve_followup_context(
    question: str,
    history: List[Dict[str, Any]],
) -> Tuple[str, Optional[str], str]:
    q_lower = question.lower().strip()
    intent = _detect_intent(q_lower)
    focused_aspect = _detect_aspect_focus(q_lower)
    effective_query = question.strip()

    if history:
        last_assistant = next(
            (m for m in reversed(history) if m.get("role") == "assistant"), None
        )
        last_user = next((m for m in reversed(history) if m.get("role") == "user"), None)
        if not focused_aspect and _is_followup_reference(q_lower) and last_assistant:
            prior_asp = last_assistant.get("focusedAspect")
            if prior_asp:
                focused_aspect = prior_asp
                effective_query = f"{effective_query} {prior_asp}"
        if intent == "general" and _is_followup_reference(q_lower) and last_assistant:
            prior_intent = last_assistant.get("intent")
            if prior_intent and prior_intent != "general":
                intent = prior_intent
        if _is_followup_reference(q_lower) and last_user and len(effective_query.split()) <= 8:
            effective_query = f"{effective_query} {last_user.get('content', '')}".strip()

    return effective_query, focused_aspect, intent


def _retrieve_relevant_reviews(
    query: str,
    reviews: List[Dict[str, Any]],
    intent: str,
    focused_aspect: Optional[str],
    top_k: int = 6,
) -> Tuple[List[Dict[str, Any]], int]:
    if not reviews:
        return [], 0

    docs = []
    for r in reviews:
        asp_str = " ".join(a.get("aspect", "") for a in (r.get("aspects") or []))
        docs.append(f"{r.get('text', '')} {r.get('productName', '')} {asp_str}".strip())

    try:
        vectorizer = TfidfVectorizer(stop_words=STOPWORDS_LIST, ngram_range=(1, 2), max_features=4000)
        doc_mat = vectorizer.fit_transform(docs)
        q_vec = vectorizer.transform([query])
        sims = (doc_mat @ q_vec.T).toarray().ravel()
    except Exception:
        sims = np.zeros(len(reviews), dtype=float)

    scored: List[Tuple[float, bool, Dict[str, Any]]] = []
    for idx, r in enumerate(reviews):
        base_sim = float(sims[idx])
        sent = r.get("overallSentiment", "Neutral")
        aspects = r.get("aspects") or []
        aspect_names = {a.get("aspect") for a in aspects}

        has_aspect_match = bool(focused_aspect and focused_aspect in aspect_names)
        if focused_aspect and not has_aspect_match and focused_aspect.lower() in r.get("text", "").lower():
            has_aspect_match = True

        boost = 0.0
        matches_intent = True
        if focused_aspect:
            if has_aspect_match:
                boost += 0.45
            else:
                matches_intent = False

        if intent in ("complaints", "why_unhappy", "improvements"):
            if sent in ("Negative", "Mixed"):
                boost += 0.30
            elif any(a.get("sentiment") == "Negative" for a in aspects):
                boost += 0.25
            else:
                matches_intent = False
        elif intent == "praise":
            if sent in ("Positive", "Mixed"):
                boost += 0.30
            elif any(a.get("sentiment") == "Positive" for a in aspects):
                boost += 0.25
            else:
                matches_intent = False

        score = base_sim + boost
        scored.append((score, matches_intent or base_sim > 0.08, r))

    matched_pool = [item for item in scored if item[1]]
    matched_count = len(matched_pool)

    if intent == "compare":
        pos_list = sorted(
            [item for item in scored if item[2].get("overallSentiment") in ("Positive", "Mixed")],
            key=lambda x: x[0],
            reverse=True,
        )[: max(1, top_k // 2)]
        neg_list = sorted(
            [item for item in scored if item[2].get("overallSentiment") in ("Negative", "Mixed")],
            key=lambda x: x[0],
            reverse=True,
        )[: max(1, top_k // 2)]
        seen_ids = set()
        picked = []
        for s_val, _, rev in pos_list + neg_list:
            rid = str(rev.get("id") or rev.get("text"))
            if rid in seen_ids:
                continue
            seen_ids.add(rid)
            picked.append((s_val, rev))
        if not picked:
            picked = [(x[0], x[2]) for x in sorted(scored, key=lambda x: x[0], reverse=True)[:top_k]]
    else:
        source_pool = matched_pool if matched_pool else scored
        source_pool.sort(key=lambda x: x[0], reverse=True)
        picked = [(x[0], x[2]) for x in source_pool[:top_k]]

    formatted = []
    for rel_score, rev in picked:
        formatted.append({
            "analysisId": str(rev.get("id") or ""),
            "quote": rev.get("text", ""),
            "productName": rev.get("productName") or "Unspecified",
            "sentiment": rev.get("overallSentiment", "Neutral"),
            "confidenceScore": round(float(rev.get("confidenceScore", 0.0)), 4),
            "reviewDate": rev.get("reviewDate"),
            "aspects": [
                {"aspect": a.get("aspect"), "sentiment": a.get("sentiment")}
                for a in (rev.get("aspects") or [])
            ],
            "relevanceScore": round(float(rel_score), 3),
        })

    return formatted, matched_count


def answer_review_question(payload: Dict[str, Any]) -> Dict[str, Any]:
    question = str(payload.get("question", "")).strip()
    if len(question) < 3:
        raise ValueError("Question must be at least 3 characters long.")

    scope = payload.get("scope") or {}
    stats = payload.get("stats") or {}
    reviews = payload.get("reviews") or []
    history = payload.get("conversationHistory") or []

    total_in_scope = int(stats.get("totalReviews", 0))
    sent_counts = stats.get("sentimentCounts") or {}
    pos_cnt = int(sent_counts.get("Positive", 0))
    neg_cnt = int(sent_counts.get("Negative", 0))
    neu_cnt = int(sent_counts.get("Neutral", 0))
    mix_cnt = int(sent_counts.get("Mixed", 0))
    aspect_aggs = stats.get("aspectAggregates") or []
    emotion_counts = stats.get("emotionCounts") or {}

    product_label = scope.get("productName") or "All Products"

    if total_in_scope == 0:
        return {
            "answer": (
                f"Insufficient evidence: 0 analyzed reviews match your current filters "
                f"(Product: {product_label}"
                f"{', From: ' + str(scope.get('startDate')) if scope.get('startDate') else ''}"
                f"{', To: ' + str(scope.get('endDate')) if scope.get('endDate') else ''}). "
                "Upload reviews, run single analysis, or broaden your product/date filters to ask questions."
            ),
            "evidenceStatus": "insufficient",
            "intent": _detect_intent(question.lower()),
            "focusedAspect": _detect_aspect_focus(question.lower()),
            "evidenceCounts": {
                "totalInScope": 0,
                "matchedReviews": 0,
                "positive": 0,
                "negative": 0,
                "neutral": 0,
                "mixed": 0,
            },
            "keyInsights": [],
            "supportingReviews": [],
            "followUpSuggestions": [
                "Clear product and date filters to inspect all uploaded reviews",
            ],
        }

    effective_query, focused_aspect, intent = _resolve_followup_context(question, history)
    supporting_reviews, matched_count = _retrieve_relevant_reviews(
        query=effective_query,
        reviews=reviews,
        intent=intent,
        focused_aspect=focused_aspect,
        top_k=6,
    )

    pos_pct = round((pos_cnt / total_in_scope) * 100)
    neg_pct = round((neg_cnt / total_in_scope) * 100)
    neu_pct = round((neu_cnt / total_in_scope) * 100)
    mix_pct = round((mix_cnt / total_in_scope) * 100)

    top_neg_aspects = sorted(
        [a for a in aspect_aggs if int(a.get("negative", 0)) > 0],
        key=lambda a: int(a.get("negative", 0)),
        reverse=True,
    )
    top_pos_aspects = sorted(
        [a for a in aspect_aggs if int(a.get("positive", 0)) > 0],
        key=lambda a: int(a.get("positive", 0)),
        reverse=True,
    )

    # Determine evidence sufficiency strictly
    if total_in_scope < 3 or (focused_aspect and matched_count == 0):
        evidence_status = "insufficient"
    elif total_in_scope < 10 or matched_count < 2:
        evidence_status = "limited"
    else:
        evidence_status = "strong"

    insights: List[str] = []
    answer_parts: List[str] = []

    if evidence_status == "insufficient":
        if focused_aspect and matched_count == 0:
            answer_parts.append(
                f"Insufficient evidence for '{focused_aspect}' in {product_label}: 0 of your {total_in_scope} scoped reviews matched '{focused_aspect}'."
            )
        else:
            answer_parts.append(
                f"Insufficient evidence ({total_in_scope} review(s) in {product_label}): at least 3 reviews are needed to identify reliable patterns."
            )
    elif intent in ("complaints", "why_unhappy"):
        if top_neg_aspects:
            top3 = top_neg_aspects[:3]
            aspect_summary = ", ".join(f"{a['aspect']} ({a['negative']} complaints)" for a in top3)
            answer_parts.append(
                f"Across {total_in_scope} reviews for {product_label}, {neg_cnt} ({neg_pct}%) are strictly negative"
                f"{f' and {mix_cnt} ({mix_pct}%) are mixed' if mix_cnt else ''}. "
                f"The most common complaint areas are {aspect_summary}."
            )
            for a in top3:
                insights.append(
                    f"{a['aspect']}: {a['negative']} negative vs {a.get('positive', 0)} positive mention(s)."
                )
        elif neg_cnt + mix_cnt > 0:
            answer_parts.append(
                f"Found {neg_cnt} negative and {mix_cnt} mixed reviews out of {total_in_scope} for {product_label}, though complaints do not cluster tightly under named catalog aspects."
            )
        else:
            answer_parts.append(
                f"No negative reviews or complaints were found across your {total_in_scope} scoped reviews for {product_label}."
            )
    elif intent == "praise":
        if top_pos_aspects:
            top3 = top_pos_aspects[:3]
            aspect_summary = ", ".join(f"{a['aspect']} ({a['positive']} positive mentions)" for a in top3)
            answer_parts.append(
                f"Across {total_in_scope} reviews for {product_label}, {pos_cnt} ({pos_pct}%) are positive"
                f"{f' plus {mix_cnt} ({mix_pct}%) mixed' if mix_cnt else ''}. "
                f"Customers most frequently praise {aspect_summary}."
            )
            for a in top3:
                insights.append(
                    f"{a['aspect']}: praised in {a['positive']} review(s) out of {a.get('total', a['positive'])} mentions."
                )
        else:
            answer_parts.append(
                f"{pos_cnt} of {total_in_scope} reviews ({pos_pct}%) express positive overall sentiment for {product_label}."
            )
    elif intent == "improvements":
        if top_neg_aspects:
            top3 = top_neg_aspects[:3]
            pri_list = ", ".join(f"{a['aspect']} ({a['negative']} complaints)" for a in top3)
            answer_parts.append(
                f"Based on {total_in_scope} reviews for {product_label}, prioritize fixing {pri_list}."
            )
            for a in top3:
                asp_name = a["aspect"]
                action = IMPROVEMENT_PLAYBOOK.get(
                    asp_name, f"Investigate recurring customer issues in {asp_name}."
                )
                insights.append(f"[{asp_name} — {a['negative']} negative mention(s)] {action}")
        else:
            answer_parts.append(
                f"No negative aspect complaints appeared in the {total_in_scope} reviews for {product_label}; insufficient complaint evidence to prioritize fixes."
            )
    elif intent == "compare":
        praise_txt = ", ".join(f"{a['aspect']} ({a['positive']})" for a in top_pos_aspects[:2]) or "general satisfaction"
        comp_txt = ", ".join(f"{a['aspect']} ({a['negative']})" for a in top_neg_aspects[:2]) or "no recurring aspect complaints"
        answer_parts.append(
            f"For {product_label} ({total_in_scope} reviews): Positive feedback is {pos_cnt} ({pos_pct}%), "
            f"Negative is {neg_cnt} ({neg_pct}%), Neutral is {neu_cnt} ({neu_pct}%), and Mixed is {mix_cnt} ({mix_pct}%). "
            f"Strengths focus on {praise_txt}, while complaints focus on {comp_txt}."
        )
        insights.append(f"Positive ({pos_cnt}, {pos_pct}%) led by {praise_txt}.")
        insights.append(f"Negative ({neg_cnt}, {neg_pct}%) led by {comp_txt}.")
    elif focused_aspect:
        target = next((a for a in aspect_aggs if a.get("aspect") == focused_aspect), None)
        if target:
            answer_parts.append(
                f"For {focused_aspect} across {total_in_scope} reviews ({product_label}): "
                f"{target.get('positive', 0)} positive, {target.get('negative', 0)} negative, and {target.get('neutral', 0)} neutral mention(s)."
            )
            insights.append(
                f"{focused_aspect} accounts for {target.get('total', 0)} total aspect mentions in this scope."
            )
        else:
            answer_parts.append(
                f"Matched {matched_count} review(s) referencing {focused_aspect} across {total_in_scope} reviews for {product_label}."
            )
    else:
        praise_txt = ", ".join(f"{a['aspect']} ({a['positive']}+)" for a in top_pos_aspects[:2])
        comp_txt = ", ".join(f"{a['aspect']} ({a['negative']}-)" for a in top_neg_aspects[:2])
        answer_parts.append(
            f"Across {total_in_scope} reviews for {product_label}: {pos_cnt} Positive ({pos_pct}%), "
            f"{neg_cnt} Negative ({neg_pct}%), {neu_cnt} Neutral ({neu_pct}%), and {mix_cnt} Mixed ({mix_pct}%)."
            f"{f' Top praised: {praise_txt}.' if praise_txt else ''}"
            f"{f' Top complaints: {comp_txt}.' if comp_txt else ''}"
        )

    if emotion_counts and not insights:
        top_emos = sorted(emotion_counts.items(), key=lambda x: x[1], reverse=True)[:2]
        if top_emos:
            insights.append(
                "Dominant emotions observed: " + ", ".join(f"{k} ({v})" for k, v in top_emos) + "."
            )

    if not focused_aspect:
        if intent in ("complaints", "why_unhappy", "improvements") and top_neg_aspects:
            focused_aspect = top_neg_aspects[0]["aspect"]
        elif intent == "praise" and top_pos_aspects:
            focused_aspect = top_pos_aspects[0]["aspect"]

    followups = []
    if focused_aspect:
        followups.append(f"What improvements should we prioritize for {focused_aspect}?")
        followups.append(f"Compare positive and negative feedback about {focused_aspect}.")
    if top_neg_aspects and top_neg_aspects[0]["aspect"] != focused_aspect:
        followups.append(f"Why are customers complaining about {top_neg_aspects[0]['aspect']}?")
    if len(followups) < 3:
        followups.append("What improvements should we prioritize?")

    return {
        "answer": " ".join(answer_parts).strip(),
        "evidenceStatus": evidence_status,
        "intent": intent,
        "focusedAspect": focused_aspect,
        "evidenceCounts": {
            "totalInScope": total_in_scope,
            "matchedReviews": matched_count,
            "positive": pos_cnt,
            "negative": neg_cnt,
            "neutral": neu_cnt,
            "mixed": mix_cnt,
        },
        "keyInsights": insights[:5],
        "supportingReviews": supporting_reviews,
        "followUpSuggestions": followups[:3],
    }
