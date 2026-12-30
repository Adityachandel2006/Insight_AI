"""
Grounded Review Summarization Engine.

Uses TF-IDF centroid extractive ranking + aggregated aspect statistics to
produce strictly evidence-backed summaries without inventing complaints or praise.
"""
from typing import Any, Dict, List

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

from .absa import IMPROVEMENT_PLAYBOOK
from .preprocessing import SAFE_STOPWORDS

STOPWORDS_LIST = list(SAFE_STOPWORDS)


def _rank_representative_reviews(
    items: List[Dict[str, Any]], top_k: int = 3
) -> List[Dict[str, Any]]:
    """
    Ranks actual review documents by TF-IDF similarity to the group centroid,
    returning the most representative real customer quotes.
    """
    valid = [item for item in items if isinstance(item.get("text"), str) and item["text"].strip()]
    if not valid:
        return []
    if len(valid) <= top_k:
        return valid

    texts = [item["text"].strip() for item in valid]
    try:
        vectorizer = TfidfVectorizer(stop_words=STOPWORDS_LIST, max_features=2000)
        matrix = vectorizer.fit_transform(texts)
        centroid = np.asarray(matrix.mean(axis=0)).ravel()
        scores = matrix.dot(centroid)
        ranked_indices = np.argsort(-scores)

        picked: List[Dict[str, Any]] = []
        seen_texts = set()
        for idx in ranked_indices:
            t_norm = texts[int(idx)].lower()
            if t_norm in seen_texts:
                continue
            seen_texts.add(t_norm)
            picked.append(valid[int(idx)])
            if len(picked) >= top_k:
                break
        return picked
    except Exception:
        return valid[:top_k]


def summarize_review_collection(payload: Dict[str, Any]) -> Dict[str, Any]:
    total_reviews = int(payload.get("totalReviews", 0))
    sentiment_counts = payload.get("sentimentCounts", {})
    aspect_aggregates = payload.get("aspectAggregates", [])
    positive_samples = payload.get("positiveSamples", [])
    negative_samples = payload.get("negativeSamples", [])

    pos_count = int(sentiment_counts.get("Positive", 0))
    neg_count = int(sentiment_counts.get("Negative", 0))
    neu_count = int(sentiment_counts.get("Neutral", 0))
    mix_count = int(sentiment_counts.get("Mixed", 0))

    # Evidence sufficiency assessment
    if total_reviews == 0:
        return {
            "evidenceStatus": "insufficient",
            "evidenceNote": "Insufficient evidence: 0 reviews match the selected scope.",
            "totalReviews": 0,
            "recurringThreshold": 2,
            "executiveSummary": "Insufficient evidence to generate a review summary because no analyzed reviews were found in this scope.",
            "positiveSummary": {
                "summary": "No positive reviews available.",
                "reviewCount": 0,
                "sharePct": 0,
                "examples": [],
            },
            "negativeSummary": {
                "summary": "No negative reviews available.",
                "reviewCount": 0,
                "sharePct": 0,
                "examples": [],
            },
            "appreciatedFeatures": [],
            "recurringComplaints": [],
            "isolatedComments": [],
            "keyTakeaways": [],
            "suggestedImprovements": [],
        }

    if total_reviews < 3:
        evidence_status = "insufficient"
        evidence_note = (
            f"Insufficient evidence: only {total_reviews} review(s) in scope. "
            "At least 3 reviews are required to distinguish recurring patterns from isolated comments."
        )
    elif total_reviews < 10:
        evidence_status = "limited"
        evidence_note = (
            f"Limited evidence ({total_reviews} reviews): insights reflect all stored records, "
            "and recurring issues require at least 2 independent mentions."
        )
    else:
        evidence_status = "strong"
        evidence_note = (
            f"Strong evidence base ({total_reviews} reviews processed across retrieval batches)."
        )

    # Recurring threshold: at least 2 mentions (or ~12% for larger collections, capped at 5)
    recurring_threshold = max(2, min(5, round(total_reviews * 0.12))) if total_reviews >= 3 else 999

    appreciated_features: List[Dict[str, Any]] = []
    recurring_complaints: List[Dict[str, Any]] = []
    isolated_comments: List[Dict[str, Any]] = []

    for asp in aspect_aggregates:
        asp_name = asp.get("aspect", "Unknown")
        asp_pos = int(asp.get("positive", 0))
        asp_neg = int(asp.get("negative", 0))
        asp_total = int(asp.get("total", 0))

        if asp_pos > 0 and asp_pos >= asp_neg:
            appreciated_features.append({
                "aspect": asp_name,
                "mentionCount": asp_pos,
                "sharePct": round((asp_pos / max(total_reviews, 1)) * 100),
                "totalAspectMentions": asp_total,
                "examples": (asp.get("posExamples") or [])[:3],
            })

        if asp_neg > 0:
            item = {
                "aspect": asp_name,
                "mentionCount": asp_neg,
                "sharePct": round((asp_neg / max(total_reviews, 1)) * 100),
                "totalAspectMentions": asp_total,
                "examples": (asp.get("negExamples") or [])[:3],
            }
            if asp_neg >= recurring_threshold:
                recurring_complaints.append({**item, "frequencyType": "recurring"})
            else:
                isolated_comments.append({**item, "frequencyType": "isolated"})

    appreciated_features.sort(key=lambda x: x["mentionCount"], reverse=True)
    recurring_complaints.sort(key=lambda x: x["mentionCount"], reverse=True)
    isolated_comments.sort(key=lambda x: x["mentionCount"], reverse=True)

    top_rep_pos = _rank_representative_reviews(positive_samples, top_k=3)
    top_rep_neg = _rank_representative_reviews(negative_samples, top_k=3)

    # Positive Feedback Summary (strictly grounded)
    pos_effective = pos_count + mix_count
    pos_share = round((pos_count / total_reviews) * 100)
    if pos_count == 0 and not appreciated_features:
        pos_summary_text = "No positive feedback was detected in the selected reviews."
    else:
        top_praise_names = [f"{f['aspect']} ({f['mentionCount']})" for f in appreciated_features[:3]]
        if top_praise_names:
            pos_summary_text = (
                f"{pos_count} review(s) ({pos_share}%) are strictly positive"
                f"{f' (plus {mix_count} mixed with positive clauses)' if mix_count else ''}. "
                f"Customers most frequently praise {', '.join(top_praise_names)}."
            )
        else:
            pos_summary_text = (
                f"{pos_count} review(s) ({pos_share}%) express positive sentiment based on overall tone."
            )

    # Negative Feedback Summary (strictly grounded)
    neg_share = round((neg_count / total_reviews) * 100)
    if neg_count == 0 and not recurring_complaints and not isolated_comments:
        neg_summary_text = "No negative feedback or product complaints were detected in the selected reviews."
    elif recurring_complaints:
        top_rec_names = [f"{c['aspect']} ({c['mentionCount']})" for c in recurring_complaints[:3]]
        neg_summary_text = (
            f"{neg_count} review(s) ({neg_share}%) are strictly negative"
            f"{f' (plus {mix_count} mixed with negative clauses)' if mix_count else ''}. "
            f"Recurring complaints center on {', '.join(top_rec_names)}."
        )
    else:
        iso_names = [f"{c['aspect']} ({c['mentionCount']})" for c in isolated_comments[:2]]
        neg_summary_text = (
            f"{neg_count} negative review(s) ({neg_share}%) were observed"
            f"{' mentioning ' + ', '.join(iso_names) if iso_names else ''}, "
            "but none meet the recurring threshold yet (isolated comments only)."
        )

    # Executive Summary (matches clean human narrative grounded in counts)
    praise_phrase = (
        " and ".join(f["aspect"] for f in appreciated_features[:2])
        if appreciated_features
        else ""
    )
    complaint_phrase = (
        " and ".join(c["aspect"] for c in recurring_complaints[:2])
        if recurring_complaints
        else ""
    )

    if praise_phrase and complaint_phrase:
        exec_summary = (
            f"Customers generally appreciate {praise_phrase}. "
            f"However, {complaint_phrase} {'are recurring complaints' if len(recurring_complaints) > 1 else 'is a recurring complaint'}."
        )
    elif praise_phrase and isolated_comments:
        exec_summary = (
            f"Customers generally appreciate {praise_phrase}. "
            f"Only isolated negative remarks appeared around {isolated_comments[0]['aspect']} "
            f"({isolated_comments[0]['mentionCount']} mention), with no recurring complaint pattern."
        )
    elif praise_phrase:
        exec_summary = (
            f"Across {total_reviews} reviews, customers consistently appreciate {praise_phrase}, "
            "with no negative aspect complaints detected."
        )
    elif complaint_phrase:
        exec_summary = (
            f"Across {total_reviews} reviews, {complaint_phrase} "
            f"{'stand out as recurring complaints' if len(recurring_complaints) > 1 else 'stands out as a recurring complaint'}, "
            "while no specific feature received repeated praise."
        )
    else:
        exec_summary = (
            f"Analyzed {total_reviews} review(s): {pos_count} positive, {neu_count} neutral, "
            f"{neg_count} negative, and {mix_count} mixed. Feature-level evidence is currently sparse."
        )

    if evidence_status == "insufficient":
        exec_summary = f"Insufficient evidence ({total_reviews} review(s)): {exec_summary}"

    # Key Takeaways
    takeaways: List[str] = [
        f"Sentiment split across {total_reviews} review(s): {pos_count} Positive ({pos_share}%), {neg_count} Negative ({neg_share}%), {neu_count} Neutral, and {mix_count} Mixed."
    ]
    if appreciated_features:
        top_f = appreciated_features[0]
        takeaways.append(
            f"Top appreciated feature is {top_f['aspect']} with {top_f['mentionCount']} positive mention(s) ({top_f['sharePct']}% of reviews)."
        )
    if recurring_complaints:
        top_c = recurring_complaints[0]
        takeaways.append(
            f"Primary recurring complaint is {top_c['aspect']} with {top_c['mentionCount']} negative mention(s) (above the recurring threshold of {recurring_threshold})."
        )
    elif isolated_comments:
        takeaways.append(
            f"Detected {len(isolated_comments)} isolated complaint area(s) (fewer than {recurring_threshold} mentions each)—monitor before treating as systemic."
        )

    # Suggested Business Improvements (strictly grounded in actual complaints)
    suggested_improvements = []
    for comp in (recurring_complaints or isolated_comments)[:4]:
        asp_name = comp["aspect"]
        suggested_improvements.append({
            "aspect": asp_name,
            "priority": "High" if comp.get("frequencyType") == "recurring" else "Monitor",
            "supportingCount": comp["mentionCount"],
            "example": comp["examples"][0]["mention"] if comp["examples"] else "",
            "recommendation": IMPROVEMENT_PLAYBOOK.get(
                asp_name,
                f"Review customer feedback citing {asp_name} ({comp['mentionCount']} mention(s)) and prioritize targeted fixes.",
            ),
        })

    return {
        "evidenceStatus": evidence_status,
        "evidenceNote": evidence_note,
        "totalReviews": total_reviews,
        "recurringThreshold": recurring_threshold,
        "sentimentCounts": {
            "Positive": pos_count,
            "Neutral": neu_count,
            "Negative": neg_count,
            "Mixed": mix_count,
        },
        "executiveSummary": exec_summary,
        "positiveSummary": {
            "summary": pos_summary_text,
            "reviewCount": pos_effective,
            "sharePct": pos_share,
            "examples": top_rep_pos[:3],
        },
        "negativeSummary": {
            "summary": neg_summary_text,
            "reviewCount": neg_count + mix_count,
            "sharePct": neg_share,
            "examples": top_rep_neg[:3],
        },
        "appreciatedFeatures": appreciated_features[:6],
        "recurringComplaints": recurring_complaints[:6],
        "isolatedComments": isolated_comments[:6],
        "keyTakeaways": takeaways,
        "suggestedImprovements": suggested_improvements,
    }
