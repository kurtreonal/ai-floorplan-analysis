"""SD6: pre-label a training labelling set with detector suggestions.

Runs the pinned ``power80`` detector over every floor plan in one *training*
labelling set and writes the proposals as suggestions into private storage
beside the page images (never into Git, never into the database). The
labelling workspace shows them as dashed boxes. A suggestion becomes a label
only when a labeller accepts it into a saved revision, and the page still
needs the Dataset Approver's approval before it counts as truth
(AGENTS.md section 12). Sealed test and validation sets are refused, so their
answer keys stay independent of the model.

Detector classes map to catalog entries named ``"<name> [<legend entry>]"``
(the trained-legend import), falling back to the bare name.

Review order (SD6 ranking): within a page, least-certain suggestions first;
pages are ranked by how many uncertain (score < 0.60) and rare-class
suggestions they hold. The ranking is printed and written to the
``--queue`` file when given.

Example:
  backend/.venv/Scripts/python.exe scripts/suggest_labelling_labels.py --set-id 2 \
      --queue D:/VED-private/.../sd6-training-review-queue.md
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

UNCERTAIN_BELOW = 0.60
RARE_CLASS_LIMIT = 5
MAXIMUM_DETECTOR_SIDE = 4096  # the app's normalization cap (docs: SD plan section 3)


def legend_map(session, classes: dict) -> dict[int, int]:
    """Model class id -> active catalog legend id; refuses unmapped classes."""
    from sqlalchemy import select

    from app.models.symbol_legend import SymbolLegend

    by_name = {row.name: row.id for row in session.scalars(select(SymbolLegend).where(SymbolLegend.is_active))}
    mapping, missing = {}, []
    for class_id, (name, entry) in classes.items():
        legend_id = by_name.get(f"{name} [{entry}]", by_name.get(name))
        if legend_id is None:
            missing.append(f"{class_id}: {name} [{entry}]")
        mapping[class_id] = legend_id
    if missing:
        raise SystemExit("Detector classes without an active catalog entry: " + "; ".join(missing))
    return mapping


def detector_view(content: bytes):
    """Upright RGB pixels in the page's labelling frame, plus the factor used
    to shrink pages larger than the app's normalization cap."""
    import io

    import cv2
    import numpy as np
    from PIL import Image, ImageOps

    with Image.open(io.BytesIO(content)) as image:
        rgb = np.asarray(ImageOps.exif_transpose(image).convert("RGB"))
    factor = min(1.0, MAXIMUM_DETECTOR_SIDE / max(rgb.shape[:2]))
    if factor < 1.0:
        rgb = cv2.resize(rgb, (round(rgb.shape[1] * factor), round(rgb.shape[0] * factor)),
                         interpolation=cv2.INTER_AREA)
    return np.ascontiguousarray(rgb), factor


def to_suggestions(rows, *, factor: float, width: int, height: int, legends: dict[int, int]):
    from app.schemas.symbol_labelling import LabellingSuggestion

    items = []
    for row in sorted(rows, key=lambda value: value["score"]):
        x1, y1, x2, y2 = (value / factor for value in row["bbox"])
        x1, y1 = max(0.0, x1), max(0.0, y1)
        x2, y2 = min(float(width), x2), min(float(height), y2)
        if x2 - x1 < 2 or y2 - y1 < 2:
            continue
        items.append(LabellingSuggestion(
            id=f"s{len(items) + 1:04d}", x=round(x1, 2), y=round(y1, 2),
            width=round(x2 - x1, 2), height=round(y2 - y1, 2),
            catalog_legend_id=legends[row["class_id"]], score=round(float(row["score"]), 4),
            model_class_id=row["class_id"]))
    return items


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--set-id", type=int, required=True)
    parser.add_argument("--queue", type=Path, help="Write the ranked review queue (Markdown) here.")
    parser.add_argument("--overwrite", action="store_true", help="Replace existing suggestion files.")
    args = parser.parse_args()

    from sqlalchemy.orm import Session

    from app.ai.floor_plan_interpretation import multiclass_symbol_detector as runtime
    from app.core.config import get_processed_directory, get_settings
    from app.core.database import get_engine
    from app.repositories import symbol_labelling_repository as repository
    from app.services.symbol_labelling_service import _stored_path, suggestions_document, suggestions_path

    settings = get_settings()
    processed = get_processed_directory(settings)
    classes = runtime.verify_artifacts()
    options = runtime.envelope()
    detector = {"profile": runtime.PROFILE, "configuration_sha256": runtime.configuration_sha256(),
                "device": str(options["device"]), "threshold": str(runtime.THRESHOLD)}
    with Session(get_engine()) as session:
        labelling_set = repository.get_set(session, args.set_id)
        if labelling_set is None:
            raise SystemExit("Labelling set not found.")
        if labelling_set.purpose != "training":
            raise SystemExit(f"Refused: set {args.set_id} is a {labelling_set.purpose} set. Suggestions are "
                             "only for training sets, so test and validation answer keys stay independent.")
        legends = legend_map(session, classes)
        pages = [page for page in repository.list_pages(session, args.set_id) if page.page_kind == "layout"]
        print(f"Set {labelling_set.id} '{labelling_set.name}': {len(pages)} floor plans; detector "
              f"{detector['profile']} on {detector['device']}", flush=True)
        results = []
        for number, page in enumerate(pages, start=1):
            target = suggestions_path(processed, page)
            if target.exists() and not args.overwrite:
                document = json.loads(target.read_text(encoding="utf-8"))
                results.append((page, document["items"], "kept"))
                print(f"[{number}/{len(pages)}] page {page.id}: kept {len(document['items'])} existing", flush=True)
                continue
            content = _stored_path(processed, page).read_bytes()
            if hashlib.sha256(content).hexdigest() != page.source_sha256:
                raise SystemExit(f"Page {page.id}: stored image hash mismatch.")
            rgb, factor = detector_view(content)
            if (round(rgb.shape[1] / factor), round(rgb.shape[0] / factor)) != (page.width, page.height):
                raise SystemExit(f"Page {page.id}: upright size differs from the recorded page size.")
            started = time.perf_counter()
            rows, truncated = runtime.locate(rgb)
            items = to_suggestions(rows, factor=factor, width=page.width, height=page.height, legends=legends)
            document = suggestions_document(page, detector={**detector, "truncated": str(bool(truncated))},
                                            generated_at=datetime.now(UTC), items=items)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps(document), encoding="utf-8")
            results.append((page, document["items"], "new"))
            print(f"[{number}/{len(pages)}] page {page.id} ({page.project_group}): {len(items)} suggestions"
                  f"{' (truncated)' if truncated else ''} in {time.perf_counter() - started:.0f} s", flush=True)

    class_counts = Counter(row["model_class_id"] for _, items, _ in results for row in items)
    ranked = []
    for page, items, _ in results:
        uncertain = sum(row["score"] < UNCERTAIN_BELOW for row in items)
        rare = sum(class_counts[row["model_class_id"]] < RARE_CLASS_LIMIT for row in items)
        ranked.append((uncertain + 2 * rare, uncertain, rare, len(items), page))
    ranked.sort(key=lambda row: (-row[0], row[4].display_order))
    lines = [f"# SD6 review queue: labelling set {args.set_id}", "",
             f"Generated {datetime.now(UTC).date()} with {detector['profile']} "
             f"(configuration {detector['configuration_sha256'][:16]}…). Suggestions are not labels: accept, "
             "correct or dismiss each one, add every missed symbol, then mark the page complete.", "",
             "| Order | Page id | Drawing set | Suggestions | Uncertain (< 0.60) | Rare class | Priority |",
             "|---|---|---|---|---|---|---|"]
    for order, (priority, uncertain, rare, total, page) in enumerate(ranked, start=1):
        lines.append(f"| {order} | {page.id} | {page.project_group} | {total} | {uncertain} | {rare} | {priority} |")
    text = "\n".join(lines) + "\n"
    print(text)
    if args.queue:
        args.queue.write_text(text, encoding="utf-8")
        print(f"Queue written to {args.queue}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
