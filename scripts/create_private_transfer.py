"""Create the encrypted private device-transfer archive (see docs/MIGRATION_HANDOFF.md).

Packs C:/VED-private plus the repository's Git-ignored private files into one
streaming AES-256-GCM archive. A fresh random key is written to a SEPARATE key
folder; move the archive and the key by different routes. Per-file SHA-256
hashes are stored in TRANSFER_MANIFEST.json, the archive's last tar member.

Usage (from the repo root):
    backend\\.venv\\Scripts\\python.exe scripts\\create_private_transfer.py --out-dir <dir> --key-dir <dir>
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import io
import json
import os
from pathlib import Path
import sys
import tarfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
from private_transfer_common import EncryptingWriter, encode_key, new_key  # noqa: E402

REPO = Path(__file__).resolve().parents[1]
PRIVATE_ROOT = Path("C:/VED-private")
# (archive prefix, source path). Missing optional sources are reported and skipped.
SOURCES = [
    ("VED-private", PRIVATE_ROOT),
    ("repo/.env", REPO / ".env"),
    ("repo/frontend/.env.local", REPO / "frontend/.env.local"),
    ("repo/storage", REPO / "storage"),
    ("repo/models/vlm", REPO / "models/vlm"),
    ("repo/docs/blueprints", REPO / "docs/blueprints"),
    ("repo/docs/electrical-symbols", REPO / "docs/electrical-symbols"),
    ("repo/outputs", REPO / "outputs"),
]
REQUIRED = {"VED-private", "repo/.env", "repo/storage"}
SKIP_DIRS = {"__pycache__", "test-temp", "node_modules", ".pytest_cache"}


class HashingReader:
    def __init__(self, handle):
        self.handle, self.digest, self.count = handle, hashlib.sha256(), 0

    def read(self, size=-1):
        data = self.handle.read(size)
        self.digest.update(data)
        self.count += len(data)
        return data


def iter_files(prefix, source):
    if source.is_file():
        yield prefix, source
        return
    for dirpath, dirnames, filenames in os.walk(source, followlinks=False):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
        for name in sorted(filenames):
            path = Path(dirpath) / name
            if path.is_file() and not path.is_symlink():
                yield f"{prefix}/{path.relative_to(source).as_posix()}", path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, required=True)
    parser.add_argument("--key-dir", type=Path, required=True)
    args = parser.parse_args()
    stamp = datetime.now().strftime("%Y%m%d")
    archive = args.out_dir / f"VED-private-transfer-{stamp}.tar.vedx"
    key_file = args.key_dir / f"VED-private-transfer-{stamp}.key"
    if args.out_dir.resolve() == args.key_dir.resolve():
        sys.exit("Key and archive must be in different folders.")
    for target in (archive, key_file):
        if target.exists():
            sys.exit(f"Refusing to overwrite existing {target}")
        if PRIVATE_ROOT in target.resolve().parents:
            sys.exit("Output must be outside C:/VED-private (it is being archived).")
    for prefix, source in SOURCES:
        if not source.exists():
            if prefix in REQUIRED:
                sys.exit(f"Required source missing: {prefix}")
            print(f"skip (absent): {prefix}")
    args.out_dir.mkdir(parents=True, exist_ok=True)
    args.key_dir.mkdir(parents=True, exist_ok=True)

    key = new_key()
    with open(key_file, "x", encoding="ascii") as handle:
        handle.write(encode_key(key))

    entries, total, started = [], 0, time.time()
    with open(archive, "xb") as raw:
        writer = EncryptingWriter(raw, key)
        with tarfile.open(fileobj=writer, mode="w|", format=tarfile.PAX_FORMAT) as tar:
            for prefix, source in SOURCES:
                if not source.exists():
                    continue
                for name, path in iter_files(prefix, source):
                    stat = path.stat()
                    info = tarfile.TarInfo(name)
                    info.size, info.mtime, info.mode = stat.st_size, int(stat.st_mtime), 0o600
                    with open(path, "rb") as handle:
                        reader = HashingReader(handle)
                        tar.addfile(info, reader)
                    if reader.count != stat.st_size:
                        sys.exit(f"File changed while archiving: {name}")
                    entries.append({"path": name, "size": stat.st_size, "sha256": reader.digest.hexdigest()})
                    total += stat.st_size
                    if len(entries) % 2000 == 0:
                        print(f"  {len(entries)} files, {total / 2**30:.2f} GiB", flush=True)
            manifest = json.dumps({
                "created_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "file_count": len(entries), "total_bytes": total, "files": entries,
            }, indent=1).encode()
            info = tarfile.TarInfo("TRANSFER_MANIFEST.json")
            info.size, info.mtime = len(manifest), int(time.time())
            tar.addfile(info, io.BytesIO(manifest))
        writer.close()

    digest = hashlib.sha256()
    with open(archive, "rb") as handle:
        for block in iter(lambda: handle.read(8 * 2**20), b""):
            digest.update(block)
    summary = {
        "archive": archive.name, "archive_bytes": archive.stat().st_size,
        "archive_sha256": digest.hexdigest(), "file_count": len(entries),
        "plaintext_bytes": total, "key_file": key_file.name,
        "seconds": round(time.time() - started),
        "by_prefix": {p: sum(e["size"] for e in entries if e["path"].startswith(p + "/") or e["path"] == p)
                      for p, _ in SOURCES},
    }
    (args.out_dir / "TRANSFER_VERIFICATION.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
