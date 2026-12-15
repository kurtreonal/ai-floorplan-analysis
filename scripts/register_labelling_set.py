"""Register a split's pages as an Admin symbol-labelling set.

Reads an owner-approved split record (JSON with ``test_pages`` /
``validation_pages`` entries: drive_id, kind, set, sha256) and the folder of
downloaded originals (files named ``<drive_id>__...``). The record lists only
set names for training (``train``), so ``--split train`` also needs the
download ``--manifest`` and takes every page whose name starts with that set's
number. Untitled scans never match a set and stay excluded. Each page is
hash-checked and copied verbatim into private processed storage; sources are
never modified. Without ``--commit`` it only prints what it would register.

Example:
  backend/.venv/Scripts/python.exe scripts/register_labelling_set.py \
      --split-record D:/VED-private/.../sd0-split-approved-v2-20261211.json \
      --originals D:/VED-private/.../originals --split test \
      --name "SD0 test v2" --purpose sealed_test --actor-user-id 1 --commit
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
SET_NUMBER = re.compile(r"(\d+)-")


def training_entries(record: dict, manifest: dict) -> list[dict]:
    """Pages of the record's training sets, from the download manifest."""
    sets = set(record["train"])
    held_out = {row["drive_id"] for row in record["test_pages"] + record["validation_pages"]}
    entries = []
    for row in manifest["files"]:
        match = SET_NUMBER.match(row["drive_name"] or "")
        group = f"set-{int(match.group(1)):02d}" if match else None
        if group in sets and row["drive_id"] not in set(record["unassigned_drive_ids"]):
            if row["drive_id"] in held_out:
                raise ValueError(f"Training page {row['drive_id']} is also a test or validation page.")
            entries.append({"drive_id": row["drive_id"], "set": group, "sha256": row["sha256"],
                            "kind": "legend" if "legend" in row["drive_name"].lower() else "layout"})
    return entries


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--split-record", type=Path, required=True)
    parser.add_argument("--originals", type=Path, required=True)
    parser.add_argument("--split", choices=("test", "validation", "train"), required=True)
    parser.add_argument("--manifest", type=Path, help="Download manifest.json (needed for --split train).")
    parser.add_argument("--name", required=True)
    parser.add_argument("--purpose", choices=("sealed_test", "validation", "training"), required=True)
    parser.add_argument("--actor-user-id", type=int, required=True)
    parser.add_argument("--commit", action="store_true", help="Write to the configured database.")
    args = parser.parse_args()

    from sqlalchemy.orm import Session

    from app.core.config import get_processed_directory, get_settings
    from app.core.database import get_engine
    from app.models import User
    from app.services.symbol_labelling_service import PageSource, register_set

    raw = args.split_record.read_bytes()
    record = json.loads(raw)
    if args.split == "train":
        if args.manifest is None:
            parser.error("--split train needs --manifest")
        entries = training_entries(record, json.loads(args.manifest.read_bytes()))
    else:
        entries = record[f"{args.split}_pages"]
    sources = []
    for entry in sorted(entries, key=lambda row: (row["set"], row["kind"] != "layout", row["drive_id"])):
        matches = sorted(args.originals.glob(f"{entry['drive_id']}__*"))
        if len(matches) != 1:
            print(f"Source for {entry['drive_id']} not found exactly once.", file=sys.stderr)
            return 2
        sources.append(PageSource(path=matches[0], page_kind=entry["kind"],
                                  project_group=entry["set"], expected_sha256=entry["sha256"]))
    layouts = sum(source.page_kind == "layout" for source in sources)
    print(f"{args.name}: {len(sources)} pages ({layouts} layouts, {len(sources) - layouts} legends), "
          f"purpose {args.purpose}")
    if not args.commit:
        print("Dry run: nothing written. Add --commit to register.")
        return 0
    settings = get_settings()
    with Session(get_engine()) as session:
        actor = session.get(User, args.actor_user_id)
        if actor is None:
            print("Actor user not found.", file=sys.stderr)
            return 2
        labelling_set = register_set(
            session, actor=actor, processed_directory=get_processed_directory(settings),
            name=args.name, purpose=args.purpose, sources=sources,
            split_record_sha256=hashlib.sha256(raw).hexdigest())
        print(f"Registered labelling set {labelling_set.id}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
