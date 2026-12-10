import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from score_labelling_set import matches, score_page, summarize, wilson  # noqa: E402


def symbol(x, y, w=20, h=20, name="Duplex outlet [sheet-1:L1]"):
    return {"kind": "symbol", "x": x, "y": y, "width": w, "height": h, "catalog_legend_name": name}


def proposal(x1, y1, x2, y2, score=0.9, name="Duplex outlet [sheet-1:L1]"):
    return {"bbox": [x1, y1, x2, y2], "score": score, "class_name": name}


def test_wilson_matches_reference_values():
    assert wilson(9, 10) == (0.5958, 0.9821)
    assert wilson(0, 0) is None


def test_center_rule_accepts_small_offsets_that_fail_iou():
    label = (100, 100, 110, 110)
    assert matches((103, 103, 113, 113), label)        # IoU ~0.32, centre 4.2 px <= 5 px
    assert not matches((108, 108, 118, 118), label)    # centre 11.3 px away


def test_one_to_one_matching_class_awareness_and_skip_areas():
    labels = [symbol(0, 0), symbol(100, 0), {"kind": "ignore", "x": 300, "y": 0, "width": 50, "height": 50}]
    proposals = [proposal(0, 0, 20, 20, 0.9), proposal(1, 1, 21, 21, 0.8),      # duplicate -> FP
                 proposal(100, 0, 120, 20, 0.7, name="Smoke detector [x]"),     # wrong class
                 proposal(310, 10, 330, 30, 0.95)]                              # inside skip area
    tp, fp, fn = score_page(labels, proposals, class_aware=True)
    assert tp == ["Duplex outlet [sheet-1:L1]"]
    assert sorted(fp) == ["Duplex outlet [sheet-1:L1]", "Smoke detector [x]"]
    assert fn == ["Duplex outlet [sheet-1:L1]"]
    tp, fp, fn = score_page(labels, proposals, class_aware=False)
    assert (len(tp), len(fp), len(fn)) == (2, 1, 0)


def test_summary_reports_counts_intervals_and_count_error():
    report = summarize([("p1", ["a", "a"], ["a"], ["b"])])
    row = report["per_class"]["a"]
    assert (row["tp"], row["fp"], row["fn"]) == (2, 1, 0)
    assert row["signed_count_error_by_page"] == {"p1": 1}
    assert row["insufficient_support"] is True
    assert report["per_class"]["b"]["recall"] == 0
    assert report["pooled"] == {"tp": 2, "fp": 1, "fn": 1, "precision": 2 / 3, "recall": 2 / 3}
