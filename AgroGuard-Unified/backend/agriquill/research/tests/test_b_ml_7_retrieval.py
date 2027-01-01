from __future__ import annotations

import json

import pytest

from research.b_ml_7_eval import BENCHMARK_PATH, evaluate_keyword_baseline, score_query_hits


def test_r9_true_recall_divides_by_all_expected_notes_while_hit_rate_tracks_any() -> None:
    scored = score_query_hits(["a.md", "x.md", "y.md"], ["a.md", "b.md", "c.md"])
    assert scored["recall_at_k"] == pytest.approx(1.0 / 3.0)
    assert scored["hit_rate_at_k"] == 1.0
    assert scored["rr"] == 1.0


def test_b_ml_7_has_50_unique_queries_and_runs_baseline() -> None:
    spec = json.loads(BENCHMARK_PATH.read_text(encoding="utf-8"))
    queries = spec["queries"]
    assert len(queries) == 50
    assert len({q["id"] for q in queries}) == 50
    assert len({q["question"] for q in queries}) == 50
    assert all(q["expected_notes"] for q in queries)

    report = evaluate_keyword_baseline(k=5)
    assert report["overall"]["n"] == 50
    assert 0.0 <= report["overall"]["recall_at_k"] <= report["overall"]["hit_rate_at_k"] <= 1.0
    assert set(report["by_tier"]) == {"exact_term", "multi_concept", "paraphrase"}
    assert (
        report["by_tier"]["exact_term"]["recall_at_k"]
        > report["by_tier"]["paraphrase"]["recall_at_k"]
    )
