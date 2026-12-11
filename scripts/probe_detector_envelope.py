"""SD1 probe: run detector inference-envelope variants over a split's pages.

Offline: no database writes, no training, originals untouched. For each page
the app's own normalization runs on a hash-verified staged copy, then the
served detector runs once per variant. Reported per variant: run time,
proposal counts, truncation, tile-limit failures and agreement with the
``baseline`` variant (same class, IoU >= 0.5). With ``--export`` (an approved
Admin labelling export) each variant is also scored with
``score_labelling_set.py`` rules; without it no accuracy is claimed.

Example:
  backend/.venv/Scripts/python.exe scripts/probe_detector_envelope.py \
      --split-record D:/VED-private/.../sd0-split-approved-v2-20261211.json \
      --originals D:/VED-private/.../originals --split test \
      --output D:/VED-private/.../sd1-envelope-<date> --variants baseline,scale150
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "scripts"))

# Named envelopes. "baseline" is the pinned power80 behaviour.
VARIANTS = {
    "baseline": {},
    "cap1000": {"max_candidates": 1000},
    "scale150": {"detector_scale": 1.5, "max_tiles": 2000, "max_candidates": 1000},
    "scale200": {"detector_scale": 2.0, "max_tiles": 3000, "max_candidates": 1000},
    "tile384_scale150": {"detector_scale": 1.5, "tile_size": 384, "max_tiles": 2000, "max_candidates": 1000},
    # Same envelopes on the GPU (needs a CUDA build of PyTorch); "gpu" must
    # reproduce "baseline" before GPU timings are trusted.
    "gpu": {"device": "cuda:0"},
    "gpu_scale150": {"device": "cuda:0", "detector_scale": 1.5, "max_tiles": 2000, "max_candidates": 1000},
    "gpu_scale200": {"device": "cuda:0", "detector_scale": 2.0, "max_tiles": 3000, "max_candidates": 1000},
    # SD2 detector-view cleanup ablations (native scale).
    "flatten": {"cleanup": "flatten"},
    "channel": {"cleanup": "channel"},
    "flatten_channel": {"cleanup": "flatten+channel"},
}


def agreement(reference, rows) -> dict:
    from score_labelling_set import iou

    used, matched = set(), 0
    for row in rows:
        for index, other in enumerate(reference):
            if index not in used and other["class_id"] == row["class_id"] and iou(row["bbox"], other["bbox"]) >= .5:
                used.add(index)
                matched += 1
                break
    return {"matched_baseline": matched, "baseline_only": len(reference) - matched, "variant_only": len(rows) - matched}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--split-record", type=Path, required=True)
    parser.add_argument("--originals", type=Path, required=True)
    parser.add_argument("--split", choices=("test", "validation"), required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--variants", default="baseline,scale150")
    parser.add_argument("--export", type=Path, help="Approved labelling export to score against (optional).")
    args = parser.parse_args()

    import numpy as np
    from PIL import Image

    from app.ai.floor_plan_interpretation import multiclass_symbol_detector as runtime
    from app.services.image_normalization import normalize_image

    names = [name.strip() for name in args.variants.split(",") if name.strip()]
    unknown = [name for name in names if name not in VARIANTS]
    if unknown or "baseline" not in names:
        print(f"Variants must include 'baseline' and come from: {', '.join(VARIANTS)}", file=sys.stderr)
        return 2
    args.output.mkdir(parents=True, exist_ok=False)
    (args.output / "staging").mkdir()
    (args.output / "normalized").mkdir()
    (args.output / "proposals").mkdir()
    pages = [row for row in json.loads(args.split_record.read_text(encoding="utf-8"))[f"{args.split}_pages"]
             if row["kind"] == "layout"]
    classes = runtime.verify_artifacts()
    report = {"format": "ved-sd1-envelope-probe-v1", "profile": runtime.PROFILE,
              "checkpoint_sha256": runtime.CHECKPOINT_SHA256, "split": args.split,
              "variants": {name: VARIANTS[name] for name in names}, "pages": []}
    for index, page in enumerate(pages, start=1):
        source = next(iter(sorted(args.originals.glob(f"{page['drive_id']}__*"))), None)
        data = source.read_bytes() if source else b""
        if hashlib.sha256(data).hexdigest() != page["sha256"]:
            print(f"Source for page {index} is missing or changed.", file=sys.stderr)
            return 2
        staged = args.output / "staging" / f"{page['drive_id']}.jpg"
        staged.write_bytes(data)
        normalized = normalize_image(source_path=staged, source_mime_type="image/jpeg",
                                     processed_directory=args.output / "normalized", floor_plan_id=1,
                                     processing_job_id=index)
        with Image.open(normalized.absolute_output_path) as image:
            rgb = np.asarray(image.convert("RGB"))
        entry = {"drive_id": page["drive_id"], "set": page["set"], "sha256": page["sha256"],
                 "size": [int(rgb.shape[1]), int(rgb.shape[0])], "variants": {}}
        baseline_rows = None
        for name in names:
            started = time.perf_counter()
            try:
                rows, truncated = runtime.locate(rgb, VARIANTS[name])
                rows = [{"bbox": [float(value) for value in row["bbox"]], "class_id": row["class_id"],
                         "score": float(row["score"])} for row in rows]
                result = {"proposals": len(rows), "truncated": bool(truncated),
                          "per_class": dict(Counter(classes[row["class_id"]][0] for row in rows).most_common())}
                (args.output / "proposals" / f"{name}__{page['drive_id']}.json").write_text(json.dumps(rows), encoding="utf-8")
                if name == "baseline":
                    baseline_rows = rows
                elif baseline_rows is not None:
                    result["agreement"] = agreement(baseline_rows, rows)
            except runtime.shared.ExperimentalDetectorUnavailable as error:
                result = {"error": str(error)}
            result["seconds"] = round(time.perf_counter() - started, 1)
            entry["variants"][name] = result
            print(f"[{index}/{len(pages)}] {page['set']} {name}: {result.get('proposals')} proposals, "
                  f"{result['seconds']}s{' ERROR ' + result['error'] if 'error' in result else ''}", flush=True)
        report["pages"].append(entry)
        (args.output / "report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")

    summary = {}
    for name in names:
        results = [page["variants"][name] for page in report["pages"]]
        ok = [result for result in results if "error" not in result]
        summary[name] = {"pages_ok": len(ok), "errors": len(results) - len(ok),
                         "proposals": sum(result["proposals"] for result in ok),
                         "truncated_pages": sum(result["truncated"] for result in ok),
                         "seconds_total": round(sum(result["seconds"] for result in results), 1)}
        if name != "baseline":
            summary[name]["agreement"] = {key: sum(result.get("agreement", {}).get(key, 0) for result in ok)
                                          for key in ("matched_baseline", "baseline_only", "variant_only")}
    report["summary"] = summary
    if args.export:
        from score_labelling_set import score_page, summarize

        export = json.loads(args.export.read_text(encoding="utf-8"))
        names_by_class = {index: f"{label} [{entry}]" for index, (label, entry) in classes.items()}
        key_by_sha = {page["sha256"]: page["drive_id"] for page in report["pages"]}
        scores = {}
        for name in names:
            class_pages, location_pages = [], []
            for approved in export["approved_pages"]:
                key = key_by_sha.get(approved["source_sha256"])
                path = args.output / "proposals" / f"{name}__{key}.json"
                if not key or not path.is_file():
                    continue
                rows = [{**row, "class_name": names_by_class[row["class_id"]]}
                        for row in json.loads(path.read_text(encoding="utf-8"))]
                class_pages.append((key, *score_page(approved["items"], rows, class_aware=True)))
                location_pages.append((key, *score_page(approved["items"], rows, class_aware=False)))
            scores[name] = {"scored_pages": len(class_pages), "class_and_location": summarize(class_pages)["pooled"],
                            "location_only": summarize(location_pages)["pooled"]}
        report["scores"] = scores
    (args.output / "report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(json.dumps(report["summary"], indent=1))
    if "scores" in report:
        print(json.dumps(report["scores"], indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
