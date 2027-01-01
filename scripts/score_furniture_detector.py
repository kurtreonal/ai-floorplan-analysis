"""Measure the furniture detector, and keep made-up and real pages strictly apart.

``pages``  scores made-up pages with complete labels (``prepare_furniture_dataset.py test``):
           precision and recall per class with 95% Wilson intervals, how often the direction
           is right, false finds per page on pages without furniture, and time per page.
           A find is right when it has the right name and overlaps the label by at least half
           (intersection over union 0.5). Good results here do not prove that it works on
           real sheets.
``real``   compares the finds on real pages with a reading: a person's own list of the furniture on
           them, written before the detector saw those pages. Pieces that the reader was not sure
           about, and parts that nobody could read, count neither for nor against the detector.
           It is one person's reading and not an approved label set, and the report says so.

A test that is kept apart (the frozen made-up pages, or a reading marked ``kept_apart``) refuses
``--sweep``: the threshold is chosen on tuning and development pages only.

Reports hold counts only. Real pages, readings and pictures are private and stay in
``storage/training/``.

Example:
  backend/.venv/Scripts/python.exe scripts/score_furniture_detector.py pages \
      --weights storage/training/furniture-run-v1/train/weights/best.pt --device cuda:0 \
      --pages storage/training/furniture-test-v1 --output storage/training/furniture-score-v1
  backend/.venv/Scripts/python.exe scripts/score_furniture_detector.py real \
      --weights storage/training/furniture-run-v1/train/weights/best.pt --device cuda:0 --scale found \
      --reading storage/training/reading.json --output storage/training/furniture-real-v1
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import statistics
import sys
from collections import Counter, defaultdict
from dataclasses import asdict
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import cv2  # noqa: E402
import numpy as np  # noqa: E402

import furniture_detector as detector_tools  # noqa: E402
from furniture_shapes import _NO_DIRECTION as NO_DIRECTION, CLASSES  # noqa: E402
from prepare_furniture_dataset import TEST_KIND  # noqa: E402
from score_labelling_set import iou, wilson  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
RIGHT_PLACE = 0.5
READING_KIND = "ved-furniture-reading"
BACKS = {"N": 0.0, "E": 90.0, "S": 180.0, "W": 270.0}      # the side of the page where a piece has its back, as ``facing`` tells it
FOUND, MISSED, WRONG, UNSURE = (0, 150, 0), (0, 0, 230), (230, 90, 0), (150, 150, 150)      # colours, BGR


def private_folder(path: Path) -> Path:
    path = path if path.is_absolute() else ROOT / path
    if (ROOT / "storage" / "training").resolve() not in path.resolve().parents:
        raise ValueError("Write to storage/training/ only: it is private and Git-ignored.")
    if path.exists():
        raise ValueError("Refusing to replace an existing folder.")
    return path


def chosen_groups(rows, wanted):
    """The rows of the wanted groups, or all of them."""
    unknown = set(wanted or ()) - {row["group"] for row in rows}
    if unknown:
        raise ValueError(f"No such group of pages: {', '.join(sorted(unknown))}.")
    return [row for row in rows if not wanted or row["group"] in wanted]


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
    if manifest["frozen"] and args.sweep:
        raise ValueError("These pages are the frozen test. Choose the threshold on tuning pages.")
    if hashlib.sha256((folder / "pages.json").read_bytes()).hexdigest() != manifest["pages_json_sha256"]:
        raise ValueError("The labels of the test pages changed after they were frozen.")
    rows = chosen_groups(json.loads((folder / "pages.json").read_text(encoding="utf-8")), args.groups)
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
        image = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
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


# ---------------------------------------------------------------- real pages against a person's reading


def middle(box):
    return (box[0] + box[2]) / 2, (box[1] + box[3]) / 2


def inside(point, box):
    return box[0] <= point[0] <= box[2] and box[1] <= point[1] <= box[3]


def load_reading(path: Path) -> dict:
    """The reading, checked before anything runs.

    ``pages`` holds one row per page: ``tag``, ``group``, ``path``, ``sha256``, ``pixels_per_meter``
    (None when the page does not tell it), ``pieces`` and optional areas. A piece has ``names`` (one
    of them is enough), ``sure``, ``box``, optional ``back`` (N, E, S or W: the side of the page where
    its back is) and optional ``loose`` for a box that only goes around the piece. ``unread`` lists
    areas that nobody could read. ``only`` lists the judged areas of a sheet that was not read as a
    whole.
    """
    reading = json.loads(path.read_text(encoding="utf-8"))
    if reading.get("kind") != READING_KIND:
        raise ValueError("Not a reading of real pages.")
    if not reading.get("read_by") or not reading.get("date"):
        raise ValueError("Write down who read the pages (read_by) and when (date).")
    for page in reading["pages"]:
        for piece in page["pieces"]:
            if not piece["names"] or set(piece["names"]) - set(CLASSES):
                raise ValueError(f"Page {page['tag']}: a piece has an unknown name.")
            if piece.get("back") not in (None, *BACKS):
                raise ValueError(f"Page {page['tag']}: a back is N, E, S or W.")
            if piece["sure"] and page.get("only") and not any(inside(middle(piece["box"]), area) for area in page["only"]):
                raise ValueError(f"Page {page['tag']}: a sure piece lies outside the judged areas.")
    return reading


def lies_on(box, piece, strict=False):
    """Whether a find is on a piece. A box read by eye is some pixels off, so unless ``strict`` the middle and the size may tell it too."""
    if iou(box, piece["box"]) >= RIGHT_PLACE:
        return True
    if strict:
        return False
    x0, y0, x1, y1 = piece["box"]
    size = max(0.0, box[2] - box[0]) * max(0.0, box[3] - box[1]) / max(1.0, (x1 - x0) * (y1 - y0))
    if piece.get("loose"):
        return inside(middle(box), piece["box"]) and size >= 0.2
    return math.dist(middle(box), middle(piece["box"])) <= 0.5 * min(x1 - x0, y1 - y0) and 0.35 <= size <= 2.9


def judge_page(page, finds, *, strict=False):
    """Compare the finds on one real page with its reading.

    Returns ``(verdicts, found)``: one ``(find, verdict, why)`` per find, best score first, and the find
    for each place in ``page["pieces"]`` that was found. A second find on the same piece is wrong.
    ``skip`` means that the find counts neither as right nor as wrong.
    """
    pieces, verdicts, found = page["pieces"], [], {}
    for find in sorted(finds, key=lambda row: -row.score):
        here = middle(find.box)
        on = [index for index, piece in enumerate(pieces) if piece["sure"] and lies_on(find.box, piece, strict)]
        free = [index for index in on if find.name in pieces[index]["names"] and index not in found]
        if page.get("only") and not any(inside(here, area) for area in page["only"]):
            verdict = "skip", "outside the judged areas"
        elif free:
            found[max(free, key=lambda index: iou(find.box, pieces[index]["box"]))] = find
            verdict = "right", ""
        elif any(not piece["sure"] and find.name in piece["names"] and (iou(find.box, piece["box"]) >= 0.3 or inside(here, piece["box"])) for piece in pieces):
            verdict = "skip", "the reader was not sure"
        elif any(inside(here, area) for area in page.get("unread", ())):
            verdict = "skip", "could not be read"
        elif on:
            verdict = "wrong", "twice" if any(find.name in pieces[index]["names"] for index in on) else f"is {pieces[on[0]]['names'][0]}"
        else:
            verdict = "wrong", "nothing there"
        verdicts.append((find, *verdict))
    return verdicts, found


def share(part, whole):
    return {"part": part, "of": whole, "share": round(part / whole, 4) if whole else None, "share_95": wilson(part, whole)}


def summarize_real(results, *, strict=False):
    """Totals over the real pages of one group. Each result: (page, finds)."""
    right, wrong, found, real, mistakes = Counter(), Counter(), Counter(), Counter(), Counter()
    rights, founds, skipped, empty, turns = [], [], 0, [], []
    for page, finds in results:
        verdicts, hit = judge_page(page, finds, strict=strict)
        good, bad = ([find.name for find, verdict, _why in verdicts if verdict == wanted] for wanted in ("right", "wrong"))
        sure = [piece["names"][0] for piece in page["pieces"] if piece["sure"]]
        right.update(good)
        wrong.update(bad)
        real.update(sure)
        found.update(page["pieces"][index]["names"][0] for index in hit)
        mistakes.update(f"{find.name}: {why}" for find, verdict, why in verdicts if verdict == "wrong")
        skipped += len(verdicts) - len(good) - len(bad)
        if good or bad:
            rights.append(len(good) / (len(good) + len(bad)))
        if sure:
            founds.append(len(hit) / len(sure))
        if not page["pieces"]:
            empty.append(len(bad))
        for index, find in hit.items():
            piece = page["pieces"][index]
            if piece.get("back") and piece["names"][0] not in NO_DIRECTION:
                angle = detector_tools.facing(find)
                turns.append(180.0 if angle is None else turn_between(angle, BACKS[piece["back"]]))       # no answer is no help
    mean = lambda values: round(statistics.fmean(values), 4) if values else None
    return {"pages": len(results), "finds_that_are_right": share(right.total(), right.total() + wrong.total()), "pieces_found": share(found.total(), real.total()),
            "mean_of_pages": {"finds_that_are_right": mean(rights), "pieces_found": mean(founds)}, "finds_not_counted": skipped,
            "classes": {name: {"finds_that_are_right": share(right[name], right[name] + wrong[name]), "pieces_found": share(found[name], real[name])}
                        for name in CLASSES if right[name] + wrong[name] + real[name]},
            "direction_within_45_degrees": share(sum(turn <= 45 for turn in turns), len(turns)),
            "mistakes": dict(mistakes.most_common(20)), "pages_without_furniture": len(empty), "false_finds_on_them": sum(empty)}


def draw_judged(image, page, finds, zoom):
    """The page with found (green), missed (red), wrong (blue) and unsure (gray) boxes."""
    verdicts, found = judge_page(page, finds)
    picture = cv2.resize(image, None, fx=zoom, fy=zoom, interpolation=cv2.INTER_CUBIC if zoom > 1 else cv2.INTER_AREA)
    picture = cv2.addWeighted(picture, 0.75, np.full_like(picture, 255), 0.25, 0)

    def mark(box, colour, text, thick=2):
        x0, y0, x1, y1 = (round(value * zoom) for value in box)
        cv2.rectangle(picture, (x0, y0), (x1, y1), colour, thick, cv2.LINE_AA)
        cv2.putText(picture, text, (x0, max(10, y0 - 3)), cv2.FONT_HERSHEY_SIMPLEX, 0.42, colour, 1, cv2.LINE_AA)

    for index, piece in enumerate(page["pieces"]):
        if piece["sure"]:
            mark(piece["box"], FOUND if index in found else MISSED, piece["names"][0])
        else:
            mark(piece["box"], UNSURE, "?", 1)
    for find, verdict, _why in verdicts:
        if verdict == "wrong":
            mark(find.box, WRONG, f"{find.name} {find.score:.2f}")
    return picture


def write_parts(picture, folder, tag, part):
    """A large picture in pieces that a person can read."""
    height, width = picture.shape[:2]
    columns, rows = max(1, -(-width // part)), max(1, -(-height // part))
    for y in range(rows):
        for x in range(columns):
            cv2.imwrite(str(folder / f"{tag}-{y}{x}.jpg"), picture[y * height // rows:(y + 1) * height // rows, x * width // columns:(x + 1) * width // columns],
                        [cv2.IMWRITE_JPEG_QUALITY, 88])


def score_real(args) -> dict:
    path = args.reading if args.reading.is_absolute() else ROOT / args.reading
    reading = load_reading(path)
    if reading.get("kept_apart") and args.sweep:
        raise ValueError("These pages are kept apart. Choose the threshold on development pages.")
    by_group = defaultdict(list)
    for page in chosen_groups(reading["pages"], args.groups):
        by_group[page["group"]].append(page)
    finder = detector_tools.FurnitureDetector(args.weights, device=args.device, expected_sha256=args.weights_sha256, looks=args.looks, rest=args.rest)
    lowest = min(args.threshold, *args.sweep) if args.sweep else args.threshold
    groups, seconds, tiles, scales, without_scale, kept = {}, [], [], [], 0, []
    for group, pages in by_group.items():
        results = []
        for page in pages[: args.limit]:
            source = Path(page["path"])
            if hashlib.sha256(source.read_bytes()).hexdigest() != page["sha256"]:
                raise ValueError("A page changed since it was read.")
            image, known = detector_tools.read_page(source), page["pixels_per_meter"]
            try:
                finds, details = finder.find(image, pixels_per_meter=known if args.scale == "known" else None, threshold=lowest)
            except ValueError:                               # a scale far off can ask for thousands of tiles
                finds, details = [], {"scale_given": False, "pixels_per_meter": None, "seconds": None, "tiles": 0}
            if kept and details["seconds"] is not None:      # the first page also warms the model up
                seconds.append(details["seconds"])
            tiles.append(details["tiles"])
            without_scale += args.scale == "known" and known is None
            if args.scale == "found" and known:
                scales.append(None if details["pixels_per_meter"] is None else details["pixels_per_meter"] / known)
            results.append((page, finds))
            kept.append({"tag": page["tag"], "group": group, **details, "finds": [asdict(find) for find in finds]})
            if args.pictures:
                chosen = [find for find in finds if find.score >= args.threshold]
                zoom = args.view_scale / (known or details["pixels_per_meter"] or args.view_scale)
                write_parts(draw_judged(image, page, chosen, max(0.3, min(3.0, zoom))), args.output, page["tag"], args.part)
        cut = lambda limit: [(page, [find for find in finds if find.score >= limit]) for page, finds in results]
        strict = summarize_real(cut(args.threshold), strict=True)
        groups[group] = {**summarize_real(cut(args.threshold)), "with_half_overlap_only": {key: strict[key] for key in ("finds_that_are_right", "pieces_found")}}
        if args.sweep:
            groups[group]["sweep"] = {str(limit): {key: row[key]["share"] for key in ("finds_that_are_right", "pieces_found")} | {"mean_of_pages": row["mean_of_pages"]}
                                      for limit in args.sweep for row in [summarize_real(cut(limit))]}
    report = {"real_pages": True, "read_by": reading["read_by"], "date": reading["date"], "kept_apart": bool(reading.get("kept_apart")),
              "warning": "One reader's own list of the furniture, not labels that a second person approved.",
              "weights_sha256": finder.sha256, "reading_sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "threshold": args.threshold, "scale": args.scale,
              "device": args.device, "looks": args.looks, "pages_whose_scale_is_unknown": without_scale,
              "right_means": f"right name and overlap of at least {RIGHT_PLACE}, or right name, middle on the middle of the piece and about its size", "groups": groups,
              "time": {"pages": len(seconds), "median_seconds_per_page": round(statistics.median(seconds), 3) if seconds else None,
                       "slowest_seconds": round(max(seconds), 3) if seconds else None, "median_tiles_per_page": statistics.median(tiles)}}
    if scales:
        known = [value for value in scales if value]
        report["scale_found"] = {"pages": len(scales), "no_scale": len(scales) - len(known), "within_15_percent": sum(1 / 1.15 <= value <= 1.15 for value in known),
                                 "within_40_percent": sum(1 / 1.4 <= value <= 1.4 for value in known)}
    return {"report": report, "finds": kept}


def print_real(report):
    show = lambda item: "-" if item["share"] is None else f"{item['part']}/{item['of']} = {item['share']:.0%} [{item['share_95'][0]:.0%}, {item['share_95'][1]:.0%}]"
    print(f"real pages read by {report['read_by']}, scale {report['scale']}, threshold {report['threshold']}. {report['warning']}")
    for group, row in report["groups"].items():
        print(f"\n{group}: {row['pages']} pages; finds that are right {show(row['finds_that_are_right'])}; furniture found {show(row['pieces_found'])}; mean of pages {row['mean_of_pages']}")
        print(f"  with half overlap only: right {show(row['with_half_overlap_only']['finds_that_are_right'])}, found {show(row['with_half_overlap_only']['pieces_found'])}; not counted {row['finds_not_counted']}")
        for name, item in row["classes"].items():
            print(f"  {name:16s} right {show(item['finds_that_are_right']):>30s}   found {show(item['pieces_found']):>30s}")
        print(f"  back on the right side: {show(row['direction_within_45_degrees'])}")
        print(f"  pages without furniture {row['pages_without_furniture']}, false finds on them {row['false_finds_on_them']}\n  mistakes: {row['mistakes']}")
        for limit, item in row.get("sweep", {}).items():
            print(f"  at {limit}: {item}")
    print(f"\ntime: {report['time']}" + (f"\nscale: {report['scale_found']}" if "scale_found" in report else ""))


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("what", choices=("pages", "real"))
    parser.add_argument("--weights", type=Path)
    parser.add_argument("--weights-sha256")
    parser.add_argument("--pages", type=Path, help="Folder of made-up test pages.")
    parser.add_argument("--reading", type=Path, help="JSON with a person's own list of the furniture on real pages, see load_reading.")
    parser.add_argument("--output", type=Path, required=True, help="New folder inside storage/training/.")
    parser.add_argument("--threshold", type=float, default=detector_tools.THRESHOLD)
    parser.add_argument("--sweep", type=float, nargs="*", help="Also report these thresholds. Refused for pages that are kept apart.")
    parser.add_argument("--scale", choices=("known", "found"), default="known")
    parser.add_argument("--device", default="cpu")
    parser.add_argument("--looks", type=int, default=detector_tools.USUAL_LOOKS, help="1 to 4 looks at every page, turned and mirrored.")
    parser.add_argument("--rest", type=float, default=0.0, help="Seconds of rest per second of work, so the PC stays cool. Times never count it.")
    parser.add_argument("--groups", nargs="*", help="Only these groups of pages, so that a long test can run in parts.")
    parser.add_argument("--limit", type=int, help="Only the first pages of every group.")
    parser.add_argument("--pictures", action="store_true", help="Real pages: also write what was found, missed and wrong as pictures.")
    parser.add_argument("--view-scale", type=float, default=70.0, help="Pixels per metre of those pictures.")
    parser.add_argument("--part", type=int, default=1500)
    args = parser.parse_args(argv)
    if args.weights is None or (args.pages if args.what == "pages" else args.reading) is None:
        parser.error("weights and the pages or the reading are needed")
    if not 0.05 <= args.threshold <= 0.99:
        parser.error("threshold must be 0.05 to 0.99")
    args.output = private_folder(args.output)
    args.output.mkdir(parents=True)
    result = score_pages(args) if args.what == "pages" else score_real(args)
    result["report"]["created_at"] = datetime.now(UTC).isoformat()
    (args.output / "finds.json").write_text(json.dumps(result["finds"]), encoding="utf-8")
    (args.output / "report.json").write_text(json.dumps(result["report"], indent=1), encoding="utf-8")
    (print_table if args.what == "pages" else print_real)(result["report"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
