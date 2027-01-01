"""B-ML-7 retrieval benchmark harness: score keyword FTS5 baseline on 50 queries.

Runs agriquill.knowledge.search() against an isolated temporary SQLite directory
(never modifying production data_dir) and reports true Recall@k (fraction of all
expected notes retrieved in top k), HitRate@k (whether at least one expected note
appears in top k), MRR@k, zero-hit count, and 95% bootstrap CIs overall and by tier.
"""

from __future__ import annotations

import json
import tempfile
from pathlib import Path
from typing import Any

import numpy as np

from agriquill import config, knowledge, store

BENCHMARK_PATH = Path(__file__).parent / "b_ml_7_retrieval_eval.json"


def _bootstrap_ci(
    values: list[float], *, n_boot: int = 1000, seed: int = 7
) -> tuple[float, float]:
    arr = np.asarray(values, dtype=float)
    if arr.size == 0:
        return (0.0, 0.0)
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, arr.size, size=(n_boot, arr.size))
    lo, hi = np.quantile(arr[idx].mean(axis=1), (0.025, 0.975))
    return (round(float(lo), 4), round(float(hi), 4))


def score_query_hits(hit_paths: list[str], expected_notes: list[str]) -> dict[str, float]:
    """Compute true Recall@k (found / expected), HitRate@k (any found), and RR."""
    expected = set(expected_notes)
    unique_hits = set(hit_paths)
    found = len(unique_hits & expected)
    recall = found / len(expected) if expected else 0.0
    hit_rate = 1.0 if found > 0 else 0.0
    rank = next((i + 1 for i, p in enumerate(hit_paths) if p in expected), None)
    return {
        "recall_at_k": recall,
        "hit_rate_at_k": hit_rate,
        "rr": 1.0 / rank if rank is not None else 0.0,
    }


def evaluate_keyword_baseline(
    benchmark_path: Path = BENCHMARK_PATH,
    corpus_root: Path | None = None,
    k: int = 5,
) -> dict[str, Any]:
    spec = json.loads(benchmark_path.read_text(encoding="utf-8"))
    queries = spec["queries"]
    root = (corpus_root or (Path(__file__).resolve().parents[3])).resolve()

    settings = config.get_settings()
    saved = (settings.data_dir, settings.knowledge_root)
    store.close_all()
    knowledge._CHECKED.clear()
    try:
        with tempfile.TemporaryDirectory(prefix="b_ml_7_eval_") as tmp:
            settings.data_dir = tmp
            settings.knowledge_root = str(root)
            corpus_rels = {
                str(p.relative_to(root)).replace("\\", "/") for p in knowledge.corpus()
            }
            missing_expected = sorted(
                {
                    note
                    for q in queries
                    for note in q["expected_notes"]
                    if note not in corpus_rels
                }
            )
            if missing_expected:
                raise ValueError(f"Expected notes missing from corpus: {missing_expected}")

            build_info = knowledge.build(force=True)
            rows = []
            for q in queries:
                res = knowledge.search(q["question"], limit=k)
                hit_paths = [h["cite"].split("#", 1)[0] for h in res["hits"]]
                scored = score_query_hits(hit_paths, q["expected_notes"])
                rows.append(
                    {
                        "id": q["id"],
                        "tier": q["tier"],
                        **scored,
                        "zero_hits": len(hit_paths) == 0,
                        "returned_top_k": hit_paths,
                    }
                )
            store.close_all()
            knowledge._CHECKED.clear()
    finally:
        store.close_all()
        knowledge._CHECKED.clear()
        settings.data_dir, settings.knowledge_root = saved

    def summarize(subset: list[dict[str, Any]]) -> dict[str, Any]:
        recalls = [r["recall_at_k"] for r in subset]
        hits = [r["hit_rate_at_k"] for r in subset]
        mrrs = [r["rr"] for r in subset]
        return {
            "n": len(subset),
            "recall_at_k": round(float(np.mean(recalls)), 4),
            "recall_ci95": _bootstrap_ci(recalls),
            "hit_rate_at_k": round(float(np.mean(hits)), 4),
            "hit_rate_ci95": _bootstrap_ci(hits),
            "mrr_at_k": round(float(np.mean(mrrs)), 4),
            "zero_hits": sum(1 for r in subset if r["zero_hits"]),
        }

    tiers = sorted({r["tier"] for r in rows})
    return {
        "benchmark": spec["benchmark"],
        "method": "fts5_keyword_baseline",
        "k": k,
        "corpus_files": build_info["files"],
        "corpus_chunks": build_info["chunks"],
        "overall": summarize(rows),
        "by_tier": {t: summarize([r for r in rows if r["tier"] == t]) for t in tiers},
    }


if __name__ == "__main__":
    print(json.dumps(evaluate_keyword_baseline(), indent=2))
