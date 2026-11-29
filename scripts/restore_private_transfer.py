"""Verify and restore the encrypted private device-transfer archive.

Verify only (decrypts in memory, checks every file hash, writes nothing):
    backend\\.venv\\Scripts\\python.exe scripts\\restore_private_transfer.py ARCHIVE KEYFILE --verify-only

Restore (never overwrites existing files; aborts on the first conflict):
    backend\\.venv\\Scripts\\python.exe scripts\\restore_private_transfer.py ARCHIVE KEYFILE \
        --private-root C:/VED-private --repo-root .

Only needs Python 3 and the `cryptography` package (included in the backend venv).
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import sys
import tarfile

sys.path.insert(0, str(Path(__file__).resolve().parent))
from private_transfer_common import DecryptingReader, decode_key  # noqa: E402


def target_for(name, private_root, repo_root):
    parts = PurePosixPath(name).parts
    if not parts or ".." in parts or PurePosixPath(name).is_absolute():
        raise ValueError(f"Unsafe archive path: {name}")
    if parts[0] == "VED-private":
        return private_root.joinpath(*parts[1:])
    if parts[0] == "repo":
        return repo_root.joinpath(*parts[1:])
    raise ValueError(f"Unexpected archive path: {name}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("key_file", type=Path)
    parser.add_argument("--verify-only", action="store_true")
    parser.add_argument("--private-root", type=Path, default=Path("C:/VED-private"))
    parser.add_argument("--repo-root", type=Path, default=Path(__file__).resolve().parents[1])
    args = parser.parse_args()
    key = decode_key(args.key_file.read_text(encoding="ascii"))

    seen, manifest, total = {}, None, 0
    with open(args.archive, "rb") as raw:
        reader = DecryptingReader(raw, key)
        with tarfile.open(fileobj=reader, mode="r|") as tar:
            for member in tar:
                if not member.isfile():
                    raise ValueError(f"Unexpected non-file member: {member.name}")
                source = tar.extractfile(member)
                if member.name == "TRANSFER_MANIFEST.json":
                    manifest = json.loads(source.read())
                    continue
                destination = None
                if not args.verify_only:
                    destination = target_for(member.name, args.private_root.resolve(), args.repo_root.resolve())
                    if destination.exists():
                        sys.exit(f"Refusing to overwrite existing file: {destination}")
                    destination.parent.mkdir(parents=True, exist_ok=True)
                digest = hashlib.sha256()
                out = open(destination, "xb") if destination else None
                try:
                    for block in iter(lambda: source.read(2**20), b""):
                        digest.update(block)
                        if out:
                            out.write(block)
                finally:
                    if out:
                        out.close()
                seen[member.name] = (member.size, digest.hexdigest())
                total += member.size
                if len(seen) % 2000 == 0:
                    print(f"  {len(seen)} files, {total / 2**30:.2f} GiB", flush=True)
        if not reader.finished:
            raise ValueError("Archive ended before the authenticated final chunk")

    if manifest is None:
        sys.exit("FAIL: manifest missing")
    expected = {e["path"]: (e["size"], e["sha256"]) for e in manifest["files"]}
    if expected != seen:
        missing = set(expected) - set(seen)
        changed = {p for p in set(expected) & set(seen) if expected[p] != seen[p]}
        sys.exit(f"FAIL: {len(missing)} missing, {len(changed)} hash mismatches, "
                 f"{len(set(seen) - set(expected))} unexpected")
    mode = "verified" if args.verify_only else "restored"
    print(f"PASS: {len(seen)} files ({total:,} bytes) {mode}; every SHA-256 matches the manifest.")


if __name__ == "__main__":
    main()
