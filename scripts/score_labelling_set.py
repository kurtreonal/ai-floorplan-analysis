"""Score detector proposals against an approved symbol-labelling export (SD0).

Inputs:
  --export     JSON from Admin > Symbol labelling > Download approved labels
  --proposals  folder of raw proposals per page (``<page key>.json``: list of
               {bbox: [x1, y1, x2, y2], class_id, score}) in source pixels
  --pages      JSON list mapping each proposals key to a page source SHA-256
               (e.g. the SD0 baseline ``summary.json``: pages[].drive_id/sha256)

Matching (docs/SYMBOL_DETECTION_IMPROVEMENT_PLAN.md section 8): one-to-one,
greedy by score; a proposal matches an unmatched label of the same class when
IoU >= 0.5 OR its center lies within half the label's short side of the label
center. Proposals centred in a skip area are neither TP nor FP. Only approved
pages are scored; pending pages are listed, never counted. Detector classes map
to catalog names as ``"<name> [<legend entry>]"`` (the trained-legend import).
Out-of-catalog labels count as misses for class matching but take part in the
location-only score.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
IOU_THRESHOLD = 0.5
Z95 = 1.959963984540054


def wilson(successes: int, total: int) -> tuple[float, float] | None:
    if total == 0:
        return None
    p = successes / total
    denominator = 1 + Z95 ** 2 / total
    centre = (p + Z95 ** 2 / (2 * total)) / denominator
    half = Z95 * math.sqrt(p * (1 - p) / total + Z95 ** 2 / (4 * total ** 2)) / denominator
    return round(max(0.0, centre - half), 4), round(min(1.0, centre + half), 4)


def iou(a, b) -> float:
    x1, y1, x2, y2 = max(a[0], b[0]), max(a[1], b[1]), min(a[2], b[2]), min(a[3], b[3])
    inter = max(0.0, x2 - x1) * max(0.0, y2 - y1)
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - inter
    return inter / union if union > 0 else 0.0


def matches(proposal_box, label_box) -> bool:
    if iou(proposal_box, label_box) >= IOU_THRESHOLD:
        return True
    pcx, pcy = (proposal_box[0] + proposal_box[2]) / 2, (proposal_box[1] + proposal_box[3]) / 2
    lcx, lcy = (label_box[0] + label_box[2]) / 2, (label_box[1] + label_box[3]) / 2
    tolerance = min(label_box[2] - label_box[0], label_box[3] - label_box[1]) / 2
    return math.hypot(pcx - lcx, pcy - lcy) <= tolerance


def inside(box, region) -> bool:
    cx, cy = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    return region[0] <= cx <= region[2] and region[1] <= cy <= region[3]


def to_box(item) -> tuple[float, float, float, float]:
    return item["x"], item["y"], item["x"] + item["width"], item["y"] + item["height"]


def score_page(labels: list[dict], proposals: list[dict], *, class_aware: bool):
    """Return (tp, fp, fn) lists of class keys for one page."""
    ignore = [to_box(item) for item in labels if item["kind"] == "ignore"]
    truth = [(label_class(item) if class_aware else "symbol", to_box(item))
             for item in labels if item["kind"] == "symbol"]
    candidates = [(proposal["class_name"] if class_aware else "symbol", tuple(proposal["bbox"]), proposal["score"])
                  for proposal in proposals if not any(inside(proposal["bbox"], region) for region in ignore)]
    used = [False] * len(truth)
    tp, fp = [], []
    for key, box, _ in sorted(candidates, key=lambda row: -row[2]):
        hit = next((index for index, (truth_key, truth_box) in enumerate(truth)
                    if not used[index] and truth_key == key and matches(box, truth_box)), None)
        if hit is None:
            fp.append(key)
        else:
            used[hit] = True
            tp.append(key)
    fn = [truth[index][0] for index, done in enumerate(used) if not done]
    return tp, fp, fn


def label_class(item) -> str:
    return item.get("catalog_legend_name") or f"out-of-catalog: {item.get('out_of_catalog_text', '')}"


def summarize(per_page: list[tuple[str, list, list, list]]) -> dict:
    counts = defaultdict(lambda: {"tp": 0, "fp": 0, "fn": 0})
    page_counts = defaultdict(dict)
    for page, tp, fp, fn in per_page:
        for bucket, keys in (("tp", tp), ("fp", fp), ("fn", fn)):
            for key in keys:
                counts[key][bucket] += 1
        for key in {*tp, *fp, *fn}:
            predicted = tp.count(key) + fp.count(key)
            truth = tp.count(key) + fn.count(key)
            page_counts[key][page] = predicted - truth
    rows = {}
    for key, value in sorted(counts.items()):
        tp, fp, fn = value["tp"], value["fp"], value["fn"]
        precision = tp / (tp + fp) if tp + fp else None
        recall = tp / (tp + fn) if tp + fn else None
        f1 = 2 * precision * recall / (precision + recall) if precision and recall else (0.0 if tp + fp and tp + fn else None)
        rows[key] = {**value, "precision": precision, "recall": recall, "f1": f1,
                     "precision_ci95": wilson(tp, tp + fp), "recall_ci95": wilson(tp, tp + fn),
                     "truth_instances": tp + fn, "insufficient_support": tp + fn < 30,
                     "signed_count_error_by_page": page_counts[key]}
    total = {bucket: sum(row[bucket] for row in counts.values()) for bucket in ("tp", "fp", "fn")}
    total["precision"] = total["tp"] / (total["tp"] + total["fp"]) if total["tp"] + total["fp"] else None
    total["recall"] = total["tp"] / (total["tp"] + total["fn"]) if total["tp"] + total["fn"] else None
    return {"per_class": rows, "pooled": total}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--export", type=Path, required=True)
    parser.add_argument("--proposals", type=Path, required=True)
    parser.add_argument("--pages", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    sys.path.insert(0, str(ROOT / "backend"))
    from app.ai.floor_plan_interpretation import multiclass_symbol_detector as runtime
    from app.schemas.symbol_legend import SymbolLegendWrite

    classes = runtime.verify_artifacts()
    class_names = {index: SymbolLegendWrite(class_id=0, name=f"{name} [{entry}]", is_active=True).name
                   for index, (name, entry) in classes.items()}
    export = json.loads(args.export.read_text(encoding="utf-8"))
    pages_source = json.loads(args.pages.read_text(encoding="utf-8"))
    rows = pages_source["pages"] if isinstance(pages_source, dict) else pages_source
    key_by_sha = {row["sha256"]: row["drive_id"] for row in rows}
    class_pages, location_pages, missing = [], [], []
    for page in export["approved_pages"]:
        key = key_by_sha.get(page["source_sha256"])
        path = args.proposals / f"{key}.json" if key else None
        if path is None or not path.is_file():
            missing.append(page["source_sha256"])
            continue
        proposals = [{**row, "class_name": class_names[row["class_id"]]}
                     for row in json.loads(path.read_text(encoding="utf-8"))]
        class_pages.append((key, *score_page(page["items"], proposals, class_aware=True)))
        location_pages.append((key, *score_page(page["items"], proposals, class_aware=False)))
    report = {
        "format": "ved-symbol-labelling-score-v1",
        "set": export["set"], "detector_profile": runtime.PROFILE,
        "detector_checkpoint_sha256": runtime.CHECKPOINT_SHA256,
        "matching": "one-to-one by score; IoU>=0.5 or center within half the label short side; skip areas excluded",
        "scored_pages": len(class_pages), "pending_pages": len(export["pending_pages"]),
        "pages_without_proposals": missing,
        "class_and_location": summarize(class_pages),
        "location_only": summarize(location_pages),
    }
    args.output.write_text(json.dumps(report, indent=1), encoding="utf-8")
    pooled = report["class_and_location"]["pooled"]
    print(f"Scored {len(class_pages)} approved pages ({len(export['pending_pages'])} pending, "
          f"{len(missing)} without proposals). Pooled class+location: TP {pooled['tp']} FP {pooled['fp']} FN {pooled['fn']}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
