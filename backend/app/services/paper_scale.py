"""Paper sizes, and the scale a paper size and ratio give a page."""
import math


PAPER_MM = {'A5': (148, 210), 'A4': (210, 297), 'A3': (297, 420), 'A2': (420, 594),
            'A1': (594, 841), 'A0': (841, 1189)}


def paper_dimensions(paper_size, custom_width_mm=None, custom_height_mm=None):
    if paper_size == 'CUSTOM':
        if any(v is None or not math.isfinite(v) or not 0 < v <= 10000
               for v in (custom_width_mm, custom_height_mm)):
            raise ValueError('Custom sheet dimensions must be positive millimetres, at most 10000.')
        return custom_width_mm, custom_height_mm
    if custom_width_mm is not None or custom_height_mm is not None:
        raise ValueError('Custom dimensions require CUSTOM paper size.')
    if paper_size not in PAPER_MM:
        raise ValueError('Unknown paper size.')
    return PAPER_MM[paper_size]


def paper_scale(width, height, paper_size, custom_width_mm=None, custom_height_mm=None):
    """Planning fallback at 1:100, never an approved source-page calibration."""
    short, long = sorted(paper_dimensions(paper_size, custom_width_mm, custom_height_mm))
    pixel_short, pixel_long = sorted((width, height))
    if not all(math.isfinite(v) and v > 0 for v in (pixel_short, pixel_long)):
        raise ValueError('Invalid source dimensions.')
    # 1:100: paper millimetres / 10 = real metres. Fit the long page edge.
    return pixel_long / (long / 10)
