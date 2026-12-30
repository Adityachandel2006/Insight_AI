"""
Volume-Aware Competitor Comparison Engine.

Compares multiple products evaluated with the same NLP pipeline while
explicitly accounting for sample sizes, binomial margin of error, and
aspect-level trade-offs without declaring raw-percentage brand winners.
"""
import math
from typing import Any, Dict, List


def _approx_moe_pct(positive_count: int, n: int) -> float:
    """95% binomial confidence interval half-width (in percentage points)."""
    if n <= 0:
        return 0.0
    p = positive_count / n
    # Laplace-smoothed proportion for small n stability
    p_adj = (positive_count + 1) / (n + 2)
    se = math.sqrt(max(p_adj * (1.0 - p_adj), 0.01) / n)
    return round(min(50.0, 1.96 * se * 100.0), 1)


def build_competitor_comparison(payload: Dict[str, Any]) -> Dict[str, Any]:
    products: List[Dict[str, Any]] = payload.get("products", [])
    categories: List[str] = payload.get("categories", [])
    method_label: str = payload.get("analysisMethod", "InsightAI Unified Ensemble (LR + NB + SVM + Clause ABSA)")

    if len(products) < 2:
        raise ValueError("At least 2 products are required for comparison.")

    sample_sizes = [int(p.get("sampleSize", 0)) for p in products]
    min_n = min(sample_sizes)
    max_n = max(sample_sizes)

    volume_warnings: List[str] = []
    if min_n == 0:
        volume_warnings.append("One or more selected products currently have 0 stored reviews.")
    elif min_n < 5:
        volume_warnings.append(
            f"Small sample size warning: smallest dataset has only n={min_n} review(s), which produces wide margins of error."
        )

    if min_n > 0 and max_n / min_n >= 2.0:
        volume_warnings.append(
            f"Review volume imbalance detected (largest n={max_n} vs smallest n={min_n}). Compare confidence intervals and aspect counts rather than raw percentages alone."
        )

    enriched_products = []
    for prod in products:
        name = prod.get("productName", "Unknown")
        n = int(prod.get("sampleSize", 0))
        counts = prod.get("sentimentCounts", {})
        pos_c = int(counts.get("Positive", 0))
        neu_c = int(counts.get("Neutral", 0))
        neg_c = int(counts.get("Negative", 0))
        mix_c = int(counts.get("Mixed", 0))

        pos_pct = round((pos_c / n) * 100, 1) if n else 0.0
        neu_pct = round((neu_c / n) * 100, 1) if n else 0.0
        neg_pct = round((neg_c / n) * 100, 1) if n else 0.0
        mix_pct = round((mix_c / n) * 100, 1) if n else 0.0

        satisfaction = round(((pos_c + (neu_c + mix_c) * 0.5) / n) * 100, 1) if n else 0.0
        moe_pct = _approx_moe_pct(pos_c, n)

        aspect_map = prod.get("aspects", {})
        strengths = []
        weaknesses = []
        for asp_name, stats in aspect_map.items():
            a_pos = int(stats.get("positive", 0))
            a_neg = int(stats.get("negative", 0))
            a_tot = int(stats.get("total", 0))
            if a_tot == 0:
                continue
            sat_pct = round(((a_pos + int(stats.get("neutral", 0)) * 0.5) / a_tot) * 100)
            entry = {
                "aspect": asp_name,
                "satisfactionPct": sat_pct,
                "mentions": a_tot,
                "positive": a_pos,
                "negative": a_neg,
            }
            if a_pos > a_neg:
                strengths.append(entry)
            elif a_neg > a_pos:
                weaknesses.append(entry)

        strengths.sort(key=lambda x: (x["satisfactionPct"], x["mentions"]), reverse=True)
        weaknesses.sort(key=lambda x: (x["negative"], -x["satisfactionPct"]), reverse=True)

        enriched_products.append({
            "productName": name,
            "sampleSize": n,
            "marginOfErrorPct": moe_pct,
            "sentimentCounts": {
                "Positive": pos_c,
                "Neutral": neu_c,
                "Negative": neg_c,
                "Mixed": mix_c,
            },
            "sentimentPercentages": {
                "Positive": pos_pct,
                "Neutral": neu_pct,
                "Negative": neg_pct,
                "Mixed": mix_pct,
            },
            "overallSatisfactionPct": satisfaction,
            "strengths": strengths[:4],
            "weaknesses": weaknesses[:4],
            "topComplaints": (prod.get("topComplaints") or [])[:4],
            "aspects": aspect_map,
        })

    # Build category-by-category aspect comparison matrix
    category_matrix = []
    category_leaders = []
    for cat in categories:
        row: Dict[str, Any] = {"category": cat}
        best_for_cat = None
        for ep in enriched_products:
            stats = ep["aspects"].get(cat)
            if stats and stats.get("total", 0) > 0:
                tot = stats["total"]
                sat = round(((stats["positive"] + stats.get("neutral", 0) * 0.5) / tot) * 100)
                row[ep["productName"]] = sat
                row[f"{ep['productName']}__n"] = tot
                if best_for_cat is None or sat > best_for_cat["sat"]:
                    best_for_cat = {"product": ep["productName"], "sat": sat, "n": tot}
            else:
                row[ep["productName"]] = None
                row[f"{ep['productName']}__n"] = 0
        category_matrix.append(row)
        if best_for_cat:
            category_leaders.append(
                f"{cat}: {best_for_cat['product']} ({best_for_cat['sat']}% satisfaction across n={best_for_cat['n']} mention(s))"
            )

    # Objective, non-overclaiming comparative summary
    sample_desc = ", ".join(
        f"{p['productName']} (n={p['sampleSize']}, {p['overallSatisfactionPct']}% satisfaction ±{p['marginOfErrorPct']}%)"
        for p in enriched_products
    )

    tradeoff_notes = []
    for p in enriched_products:
        top_s = p["strengths"][0]["aspect"] if p["strengths"] else "no standout aspect yet"
        top_w = p["weaknesses"][0]["aspect"] if p["weaknesses"] else "no net-negative aspect"
        tradeoff_notes.append(f"{p['productName']} shows relative strength in {top_s} and friction in {top_w}")

    summary_text = (
        f"Compared {len(enriched_products)} products under the same analysis pipeline ({method_label}): "
        f"{sample_desc}. "
        f"{'; '.join(tradeoff_notes)}. "
        "Note: Sentiment percentages reflect only these analyzed review samples and do not by themselves establish overall brand superiority."
    )

    return {
        "analysisMethod": method_label,
        "methodologyNote": (
            "All compared products are processed with the identical negation-aware TF-IDF ensemble and clause-level aspect taxonomy. "
            "Confidence margins and sample sizes (n) are displayed alongside percentages to avoid drawing broad conclusions from uneven or small datasets."
        ),
        "volumeBalanced": len(volume_warnings) == 0,
        "volumeWarnings": volume_warnings,
        "categories": categories,
        "products": enriched_products,
        "categoryMatrix": category_matrix,
        "categoryHighlights": category_leaders,
        "comparisonSummary": summary_text,
    }
