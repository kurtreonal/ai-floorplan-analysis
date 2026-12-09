"""Shared streaming AES-256-GCM container used by the private device-transfer tools.

Container layout (all integers big-endian):
    MAGIC (8) | FILE_ID (16) | CHUNK_SIZE (4)
    then repeated records: LENGTH (4) | FINAL (1) | CIPHERTEXT (LENGTH bytes)

Each record encrypts one plaintext chunk with nonce FILE_ID[:4] + COUNTER (8).
The associated data binds the header, the counter and the final flag, so
reordering, substitution and truncation are all detected on decryption.
"""
from __future__ import annotations

import base64
import hashlib
import os
import struct

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

MAGIC = b"VEDXFER1"
CHUNK_SIZE = 4 * 1024 * 1024
KEY_PREFIX = "VED-TRANSFER-KEY-V1:"


def new_key() -> bytes:
    return AESGCM.generate_key(bit_length=256)


def encode_key(key: bytes) -> str:
    check = hashlib.sha256(key).hexdigest()[:8]
    return f"{KEY_PREFIX}{base64.urlsafe_b64encode(key).decode()}:{check}\n"


def decode_key(text: str) -> bytes:
    text = text.strip()
    if not text.startswith(KEY_PREFIX):
        raise ValueError("Not a VED transfer key file")
    body, check = text[len(KEY_PREFIX):].rsplit(":", 1)
    key = base64.urlsafe_b64decode(body)
    if len(key) != 32 or hashlib.sha256(key).hexdigest()[:8] != check:
        raise ValueError("Transfer key checksum mismatch")
    return key


def _aad(header: bytes, counter: int, final: bool) -> bytes:
    return header + struct.pack(">QB", counter, 1 if final else 0)


class EncryptingWriter:
    """File-like sink: buffers plaintext and writes authenticated chunks."""

    def __init__(self, raw, key: bytes):
        self.raw = raw
        self.aead = AESGCM(key)
        self.file_id = os.urandom(16)
        self.header = MAGIC + self.file_id + struct.pack(">I", CHUNK_SIZE)
        self.raw.write(self.header)
        self.buffer = bytearray()
        self.counter = 0
        self.closed = False

    def _emit(self, data: bytes, final: bool):
        nonce = self.file_id[:4] + struct.pack(">Q", self.counter)
        ct = self.aead.encrypt(nonce, bytes(data), _aad(self.header, self.counter, final))
        self.raw.write(struct.pack(">IB", len(ct), 1 if final else 0))
        self.raw.write(ct)
        self.counter += 1

    def write(self, data) -> int:
        self.buffer += data
        while len(self.buffer) > CHUNK_SIZE:
            self._emit(self.buffer[:CHUNK_SIZE], False)
            del self.buffer[:CHUNK_SIZE]
        return len(data)

    def flush(self):
        pass

    def close(self):
        if not self.closed:
            self._emit(self.buffer, True)
            self.buffer = bytearray()
            self.closed = True


class DecryptingReader:
    """File-like source: verifies and decrypts chunks in order."""

    def __init__(self, raw, key: bytes):
        self.raw = raw
        self.aead = AESGCM(key)
        self.header = raw.read(len(MAGIC) + 16 + 4)
        if len(self.header) != 28 or not self.header.startswith(MAGIC):
            raise ValueError("Not a VED transfer archive")
        self.file_id = self.header[8:24]
        self.counter = 0
        self.pending = b""
        self.offset = 0
        self.finished = False

    def _next(self) -> bool:
        if self.finished:
            return False
        head = self.raw.read(5)
        if len(head) != 5:
            raise ValueError("Archive truncated (missing final chunk)")
        length, final = struct.unpack(">IB", head)
        ct = self.raw.read(length)
        if len(ct) != length:
            raise ValueError("Archive truncated inside a chunk")
        nonce = self.file_id[:4] + struct.pack(">Q", self.counter)
        plain = self.aead.decrypt(nonce, ct, _aad(self.header, self.counter, bool(final)))
        self.pending = self.pending[self.offset:] + plain
        self.offset = 0
        self.counter += 1
        if final:
            self.finished = True
            if self.raw.read(1):
                raise ValueError("Unexpected data after final chunk")
        return True

    def read(self, size: int = -1) -> bytes:
        if size is None or size < 0:
            while self._next():
                pass
            data, self.pending, self.offset = self.pending[self.offset:], b"", 0
            return data
        while len(self.pending) - self.offset < size and self._next():
            pass
        data = self.pending[self.offset:self.offset + size]
        self.offset += len(data)
        return data
