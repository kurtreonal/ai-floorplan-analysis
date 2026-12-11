"""SD2 phone-capture cleanup for the detector view only.

Pure functions over an RGB uint8 array; the stored source and normalized images
are never changed. Each step is an ablation switch (docs/
SYMBOL_DETECTION_IMPROVEMENT_PLAN.md, SD2) and is kept only if it improves recall
on the project-separated test set. The output stays 3-channel RGB because the
detector was trained on RGB tiles.
"""
from __future__ import annotations

import numpy as np

STEPS = ("flatten", "channel")
VERSION = "scan-cleanup-v1"


def parse(value: str) -> tuple[str, ...]:
    """'' -> (); 'flatten+channel' -> ('flatten', 'channel'). Unknown steps fail."""
    steps = tuple(step for step in (value or "").split("+") if step)
    if any(step not in STEPS for step in steps) or len(set(steps)) != len(steps):
        raise ValueError("Unknown or repeated scan-cleanup step.")
    return steps


def flatten_illumination(rgb: np.ndarray) -> np.ndarray:
    """Divide out uneven lighting (shadows, folds, vignetting) per channel.

    The paper background is estimated with a large morphological closing, which
    removes thin dark ink, followed by a blur. Dividing by it makes the paper
    near-white everywhere while keeping ink contrast.
    """
    import cv2

    height, width = rgb.shape[:2]
    size = max(15, (min(height, width) // 40) | 1)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size))
    result = np.empty_like(rgb)
    for channel in range(3):
        plane = rgb[:, :, channel]
        background = cv2.GaussianBlur(cv2.morphologyEx(plane, cv2.MORPH_CLOSE, kernel), (0, 0), size / 3)
        ratio = plane.astype(np.float32) / np.maximum(background.astype(np.float32), 1.0)
        result[:, :, channel] = np.clip(ratio * 255.0, 0, 255).astype(np.uint8)
    return result


def best_contrast_channel(rgb: np.ndarray) -> np.ndarray:
    """Replace RGB with the single channel that best separates ink from paper.

    Blue/purple prints are often clearest in the red channel. The spread between
    the 2nd and 98th percentiles measures ink/paper separation.
    """
    spreads = [np.percentile(rgb[:, :, channel], 98) - np.percentile(rgb[:, :, channel], 2) for channel in range(3)]
    best = rgb[:, :, int(np.argmax(spreads))]
    return np.ascontiguousarray(np.repeat(best[:, :, None], 3, axis=2))


def apply(rgb: np.ndarray, steps: tuple[str, ...]) -> np.ndarray:
    if rgb.ndim != 3 or rgb.shape[2] != 3 or rgb.dtype != np.uint8:
        raise ValueError("Scan cleanup expects an RGB uint8 image.")
    result = rgb
    for step in steps:
        result = flatten_illumination(result) if step == "flatten" else best_contrast_channel(result)
    return result
