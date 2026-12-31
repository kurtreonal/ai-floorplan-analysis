"""Measure the furniture detector, and keep made-up and real pages strictly apart.

``pages``  scores made-up pages with complete labels (``prepare_furniture_dataset.py test``):
           precision and recall per class with 95% Wilson intervals, how often the direction
           is right, false finds per page on pages without furniture, and time per page.
           A find is right when it has the right name and overlaps the label by at least half
           (intersection over union 0.5). Good results here do not prove that it works on
           real sheets.
``look``   runs the detector on real pages and writes numbered pictures and an empty
           ``verdicts.json``. A person looks at the pictures and writes down which finds are
           wrong and what was missed. The detector's own finds are never taken as the truth.
``tally``  turns those verdicts into precision and recall. The report says who looked, and
           that this is one person's reading and not an approved label set.

Reports hold counts only. Pictures of real pages are private: ``look`` writes to
``storage/training/`` only.

Example:
  backend/.venv/Scripts/python.exe scripts/score_furniture_detector.py pages \
      --weights storage/training/furniture-run-v1/train/weights/best.pt --device cuda:0 \
      --pages storage/training/furniture-test-v1 --output storage/training/furniture-score-v1
"""
from __future__ import annotations

import argparse
import hashlib
import json
import statistics
import sys
from collections import Counter, defaultdict
from dataclasses import asdict
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import cv2  # noqa: E402

import furniture_detector as detector_tools  # noqa: E402
from furniture_shapes import CLASSES  # noqa: E402
from prepare_furniture_dataset import TEST_KIND  # noqa: E402
from score_labelling_set import iou, wilson  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RIGHT_PLACE = 0.5


def private_folder(path: Path) -> Path:
    path = path if path.is_absolute() else ROOT / path
    if (ROOT / "storage" / "training").resolve() not in path.resolve().parents:
        raise ValueError("Write to storage/training/ only: it is private and Git-ignored.")
    if path.exists():
        raise ValueError("Refusing to replace an existing folder.")
    return path


def turn_between(a, b):
    """Smallest angle between two directions, 0 to 180 degrees."""
    return abs((a - b + 180) % 360 - 180)


def match_page(labels, finds):
    """Pair finds with labels, best score first. Returns (pairs, extra finds, missed labels)."""
    free = list(range(len(labels)))
    pairs, extra = [], []
    for find in sorted(finds, key=lambda row: -row.score):
        options = [(iou(find.box, labels[index]["box"]), index) for index in free if labels[index]["name"] == find.name]
        best = max(options, default=(0.0, None))
        if best[0] >= RIGHT_PLACE:
            free.remove(best[1])
            pairs.append((find, labels[best[1]], best[0]))
        else:
            extra.append(find)
    return pairs, extra, [labels[index] for index in free]


def rates(right, extra, missed):
    found, real = right + extra, right + missed
    return {"labels": real, "finds": found, "right": right,
            "precision": round(right / found, 4) if found else None, "precision_95": wilson(right, found),
            "recall": round(right / real, 4) if real else None, "recall_95": wilson(right, real)}


def summarize(results):
    """Totals over pages of one group. Each result: (labels, finds)."""
    right, extra, missed, wrong_name = Counter(), Counter(), Counter(), Counter()
    overlaps, turns, directed, without = [], [], 0, 0
    for labels, finds in results:
        pairs, more, less = match_page(labels, finds)
        right.update(find.name for find, _label, _score in pairs)
        extra.update(row.name for row in more)
        missed.update(row["name"] for row in less)
        for label in less:                                   # seen, but under another name
            other = max(((iou(row.box, label["box"]), row.name) for row in more), default=(0.0, None))
            if other[0] >= RIGHT_PLACE:
                wrong_name[f"{label['name']} as {other[1]}"] += 1
        for find, label, score in pairs:
            overlaps.append(score)
            if label["back"] is None:
                continue
            directed += 1
            angle = detector_tools.facing(find)
            if angle is None:
                without += 1
                continue
            truth = detector_tools.facing(detector_tools.Find(label["name"], 1.0, tuple(label["box"]), tuple(label["back"]), tuple(label["front"])))
            if truth is not None:
                turns.append(turn_between(angle, truth))
    total = rates(sum(right.values()), sum(extra.values()), sum(missed.values()))
    per_class = {name: rates(right[name], extra[name], missed[name]) for name in CLASSES}
    seen = [row for row in per_class.values() if row["labels"]]
    return {"pages": len(results), "all": total, "classes": per_class,
            "mean_recall_of_classes": round(statistics.fmean(row["recall"] for row in seen), 4) if seen else None,
            "mean_precision_of_classes": round(statistics.fmean(row["precision"] or 0.0 for row in seen), 4) if seen else None,
            "wrong_name": dict(wrong_name.most_common(12)),
            "mean_overlap_of_right_finds": round(statistics.fmean(overlaps), 4) if overlaps else None,
            "direction": {"pieces_with_a_direction": directed, "no_direction_given": without,
                          "within_45_degrees": round(sum(value <= 45 for value in turns) / directed, 4) if directed else None,
                          "within_15_degrees": round(sum(value <= 15 for value in turns) / directed, 4) if directed else None}}


def score_pages(args) -> dict:
    folder = args.pages if args.pages.is_absolute() else ROOT / args.pages
    manifest = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("kind") != TEST_KIND:
        raise ValueError("Not a folder of made-up test pages.")
    if hashlib.sha256((folder / "pages.json").read_bytes()).hexdigest() != manifest["pages_json_sha256"]:
        raise ValueError("The labels of the test pages changed after they were frozen.")
    rows = json.loads((folder / "pages.json").read_text(encoding="utf-8"))
    if args.limit:
        by_group = defaultdict(list)
        for row in rows:
            by_group[row["group"]].append(row)
        rows = [row for group in by_group.values() for row in group[: args.limit]]
    finder = detector_tools.FurnitureDetector(args.weights, device=args.device, expected_sha256=args.weights_sha256, looks=args.looks, rest=args.rest)
    groups, seconds, tiles, scale_errors, kept = defaultdict(list), [], [], [], []
    lowest = min(args.threshold, *args.sweep) if args.sweep else args.threshold
    for number, row in enumerate(rows):
        data = (folder / "pages" / row["file"]).read_bytes()
        if hashlib.sha256(data).hexdigest() != row["image_sha256"]:
            raise ValueError("A test page changed after it was frozen.")
        image = cv2.imdecode(detector_tools.np.frombuffer(data, detector_tools.np.uint8), cv2.IMREAD_COLOR)
        scale = row["pixels_per_meter"] if args.scale == "known" else None
        finds, details = finder.find(image, pixels_per_meter=scale, threshold=lowest)
        groups[row["group"]].append((row["labels"], finds))
        if number:                                           # the first page also warms the model up
            seconds.append(details["seconds"])
        tiles.append(details["tiles"])
        if args.scale == "found" and row["labels"]:
            scale_errors.append(None if details["pixels_per_meter"] is None else details["pixels_per_meter"] / row["pixels_per_meter"])
        kept.append({"file": row["file"], "group": row["group"], **details, "finds": [asdict(find) for find in finds]})
    cut = lambda results, limit: [(labels, [find for find in finds if find.score >= limit]) for labels, finds in results]
    report = {"made_up_pages": True, "warning": "Made-up pages only. This does not prove that the detector works on real sheets.",
              "weights_sha256": finder.sha256, "test_manifest_sha256": hashlib.sha256((folder / "manifest.json").read_bytes()).hexdigest(),
              "threshold": args.threshold, "right_means": f"right name and overlap of at least {RIGHT_PLACE}", "scale": args.scale, "device": args.device, "looks": args.looks,
              "groups": {}}
    for group, results in groups.items():
        chosen = cut(results, args.threshold)
        if group == "no_furniture":
            counts = [len(finds) for _labels, finds in chosen]
            report["groups"][group] = {"pages": len(counts), "false_finds": sum(counts), "false_finds_per_page": round(statistics.fmean(counts), 3),
                                       "pages_without_any_false_find": sum(count == 0 for count in counts),
                                       "names": dict(Counter(find.name for _labels, finds in chosen for find in finds).most_common())}
        else:
            report["groups"][group] = summarize(chosen)
        if args.sweep:
            report["groups"][group]["sweep"] = {
                str(limit): (round(statistics.fmean(len(finds) for _labels, finds in cut(results, limit)), 3) if group == "no_furniture"
                             else {key: value for key, value in summarize(cut(results, limit))["all"].items() if key in ("precision", "recall")})
                for limit in args.sweep}
    report["time"] = {"pages": len(seconds), "median_seconds_per_page": round(statistics.median(seconds), 3) if seconds else None,
                      "slowest_seconds": round(max(seconds), 3) if seconds else None, "median_tiles_per_page": statistics.median(tiles)}
    if scale_errors:
        known = sorted(value for value in scale_errors if value)
        report["scale_found"] = {"pages": len(scale_errors), "no_scale": sum(value is None for value in scale_errors),
                                 "within_15_percent": sum(1 / 1.15 <= value <= 1.15 for value in known), "within_40_percent": sum(1 / 1.4 <= value <= 1.4 for value in known)}
    return {"report": report, "finds": kept}


def print_table(report):
    for group, row in report["groups"].items():
        print(f"\n{group}: {row['pages']} pages")
        if group == "no_furniture":
            print(f"  false finds per page {row['false_finds_per_page']}, pages without any {row['pages_without_any_false_find']}, names {row['names']}")
            continue
        print(f"  {'class':16s} {'labels':>6s} {'finds':>6s} {'precision':>22s} {'recall':>22s}")
        for name, item in [*row["classes"].items(), ("ALL", row["all"])]:
            show = lambda key: "-" if item[key] is None else f"{item[key]:.3f} [{item[key + '_95'][0]:.2f}, {item[key + '_95'][1]:.2f}]"
            print(f"  {name:16s} {item['labels']:6d} {item['finds']:6d} {show('precision'):>22s} {show('recall'):>22s}")
        print(f"  mean of the classes: precision {row['mean_precision_of_classes']}, recall {row['mean_recall_of_classes']}; direction {row['direction']}")
        print(f"  seen under another name: {row['wrong_name']}")
        if "sweep" in row:
            print(f"  by threshold: {row['sweep']}")
    print(f"\ntime: {report['time']}" + (f"\nscale: {report['scale_found']}" if "scale_found" in report else ""))


def look(args) -> dict:
    """Numbered pictures of real pages for a person, cut into parts that can be read."""
    listing = json.loads(args.images.read_text(encoding="utf-8"))
    finder = detector_tools.FurnitureDetector(args.weights, device=args.device, expected_sha256=args.weights_sha256, looks=args.looks, rest=args.rest)
    result, verdicts = [], {}
    for row in listing:
        path = Path(row["path"])
        if row.get("sha256") and hashlib.sha256(path.read_bytes()).hexdigest() != row["sha256"]:
            raise ValueError("A page changed since the list was made.")
        image = detector_tools.read_page(path)
        finds, details = finder.find(image, pixels_per_meter=row.get("pixels_per_meter"), threshold=args.threshold)
        zoom = 1.0 if details["pixels_per_meter"] is None else max(0.35, min(3.0, args.view_scale / details["pixels_per_meter"]))
        picture = detector_tools.draw_finds(image, finds, numbers=True, zoom=zoom)
        parts = []
        height, width = picture.shape[:2]
        columns, rows = max(1, -(-width // args.part)), max(1, -(-height // args.part))
        for y in range(rows):
            for x in range(columns):
                piece = picture[y * height // rows:(y + 1) * height // rows, x * width // columns:(x + 1) * width // columns]
                name = f"{row['tag']}-{y}{x}.jpg"
                cv2.imwrite(str(args.output / name), piece, [cv2.IMWRITE_JPEG_QUALITY, 88])
                parts.append(name)
        result.append({"tag": row["tag"], **details, "finds": [asdict(find) for find in finds], "parts": parts})
        verdicts[row["tag"]] = {"wrong": [], "wrong_name": [], "missed": {}, "done": False}
    (args.output / "verdicts.json").write_text(json.dumps({"looked_by": "", "date": "", "pages": verdicts}, indent=1), encoding="utf-8")
    return {"report": {"weights_sha256": finder.sha256, "threshold": args.threshold, "looks": args.looks, "pages": len(result), "finds": sum(len(row["finds"]) for row in result)}, "finds": result}


def tally(finds, verdicts) -> dict:
    """Counts from one person's reading. A find under the wrong name counts as wrong, and its piece as missed."""
    if not verdicts["looked_by"]:
        raise ValueError("Write down who looked at the pages (looked_by).")
    right, extra, missed, pages, empty_pages, empty_false = Counter(), Counter(), Counter(), 0, 0, 0
    for row in finds:
        verdict = verdicts["pages"][row["tag"]]
        if not verdict["done"]:
            continue
        count = len(row["finds"])
        wrong = {int(value) for value in [*verdict["wrong"], *verdict["wrong_name"]]}
        if any(not 0 <= value < count for value in wrong):
            raise ValueError(f"Page {row['tag']}: a verdict names a find that does not exist.")
        if set(verdict["missed"]) - set(CLASSES):
            raise ValueError(f"Page {row['tag']}: unknown class in the missed list.")
        good = [find["name"] for index, find in enumerate(row["finds"]) if index not in wrong]
        right.update(good)
        extra.update(row["finds"][index]["name"] for index in wrong)
        missed.update({name: int(value) for name, value in verdict["missed"].items()})
        pages += 1
        if not good and not sum(verdict["missed"].values()):
            empty_pages += 1
            empty_false += len(wrong)
    return {"real_pages": True, "looked_by": verdicts["looked_by"], "date": verdicts["date"],
            "warning": "One reader's own judgement, not labels that a second person approved.",
            "pages": pages, "all": rates(sum(right.values()), sum(extra.values()), sum(missed.values())),
            "classes": {name: rates(right[name], extra[name], missed[name]) for name in CLASSES if right[name] + extra[name] + missed[name]},
            "pages_without_furniture": empty_pages, "false_finds_on_them": empty_false}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=("pages", "look", "tally"))
    parser.add_argument("--weights", type=Path)
    parser.add_argument("--weights-sha256")
    parser.add_argument("--pages", type=Path, help="Folder of made-up test pages.")
    parser.add_argument("--images", type=Path, help="JSON list of real pages: tag, path, sha256, optional pixels_per_meter.")
    parser.add_argument("--output", type=Path, required=True, help="New folder; for tally, the folder that look wrote.")
    parser.add_argument("--threshold", type=float, default=detector_tools.THRESHOLD)
    parser.add_argument("--sweep", type=float, nargs="*", help="Also report these thresholds. For tuning pages, not for the frozen test.")
    parser.add_argument("--scale", choices=("known", "found"), default="known")
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--looks", type=int, default=1, help="1 to 4 looks at every page, turned and mirrored.")
    parser.add_argument("--rest", type=float, default=0.0, help="Seconds of rest per second of work, so the PC stays cool. Times never count it.")
    parser.add_argument("--limit", type=int, help="Only the first pages of every group.")
    parser.add_argument("--view-scale", type=float, default=110.0, help="Pixels per metre of the pictures for a person.")
    parser.add_argument("--part", type=int, default=1500)
    args = parser.parse_args(argv)
    if args.what == "tally":
        folder = args.output if args.output.is_absolute() else ROOT / args.output
        report = tally(json.loads((folder / "finds.json").read_text(encoding="utf-8")), json.loads((folder / "verdicts.json").read_text(encoding="utf-8")))
        (folder / "tally.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
        print(json.dumps(report, indent=1))
        return 0
    if args.weights is None or (args.pages if args.what == "pages" else args.images) is None:
        parser.error("weights and the pages or images to read are needed")
    if not 0.05 <= args.threshold <= 0.99:
        parser.error("threshold must be 0.05 to 0.99")
    args.output = private_folder(args.output)
    args.output.mkdir(parents=True)
    result = score_pages(args) if args.what == "pages" else look(args)
    result["report"]["created_at"] = datetime.now(UTC).isoformat()
    (args.output / "finds.json").write_text(json.dumps(result["finds"]), encoding="utf-8")
    (args.output / "report.json").write_text(json.dumps(result["report"], indent=1), encoding="utf-8")
    print_table(result["report"]) if args.what == "pages" else print(json.dumps(result["report"], indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
