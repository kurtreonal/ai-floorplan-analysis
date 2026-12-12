"""SD1 inference-envelope options; synthetic data only, no weights or database."""

from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

import numpy as np

from app.ai.floor_plan_interpretation import experimental_symbol_detector as shared
from app.ai.floor_plan_interpretation import multiclass_symbol_detector as multiclass
from app.ai.floor_plan_interpretation import scan_cleanup


class _RecordingModel:
    def __init__(self, boxes_per_tile=1):
        self.devices, self.boxes_per_tile = [], boxes_per_tile

    def predict(self, tiles, **kwargs):
        self.devices.append(kwargs["device"])
        return [SimpleNamespace(boxes=[SimpleNamespace(
            xyxy=np.array([[10 + 30 * index, 20, 30 + 30 * index, 40]], dtype=float),
            cls=np.array([3]), conf=np.array([.7])) for index in range(self.boxes_per_tile)]) for _ in tiles]


def _catalog(**extra):
    return {"model": _RecordingModel(boxes_per_tile=3), "classes": shared.CLASSES, "threshold": .5, **extra}


class _DefaultSettings(TestCase):
    """Isolate the tests from the machine's .env (for example DEVELOPMENT_SYMBOL_DEVICE)."""

    def setUp(self):
        settings = patch.object(multiclass, "get_settings", return_value=SimpleNamespace())
        settings.start()
        self.addCleanup(settings.stop)


class InferenceEnvelopeTests(_DefaultSettings):
    def test_default_envelope_changes_nothing_and_keeps_the_configuration_hash(self):
        self.assertEqual(multiclass._envelope_changes(multiclass.envelope()), {})
        self.assertEqual(multiclass._envelope_catalog(multiclass.envelope()),
                         {"max_candidates": 200, "max_tiles": 500, "device": "cpu"})
        baseline = multiclass.configuration_sha256()
        changed = {**multiclass.ENVELOPE_DEFAULTS, "max_candidates": 1000}
        with patch.object(multiclass, "envelope", return_value=changed):
            self.assertNotEqual(multiclass.configuration_sha256(), baseline)

    def test_overrides_are_validated_and_non_default_tiles_get_a_proportional_stride(self):
        value = multiclass.envelope({"tile_size": 384, "detector_scale": 2})
        self.assertEqual(multiclass._envelope_catalog(value)["tile_stride"], 288)
        self.assertEqual(multiclass._envelope_changes(value), {"detector_scale": 2.0, "tile_size": 384})
        for bad in ({"unknown": 1}, {"tile_size": 600}, {"detector_scale": 9}):
            with self.assertRaises(shared.ExperimentalDetectorUnavailable):
                multiclass.envelope(bad)

    def test_tiler_applies_candidate_cap_tile_cap_and_device_per_call(self):
        image = np.full((500, 600, 3), 255, np.uint8)
        rows, truncated = shared.locate(image, catalog=_catalog(max_candidates=2))
        self.assertEqual((len(rows), truncated), (2, True))
        rows, truncated = shared.locate(image, catalog=_catalog(max_candidates=5000))
        self.assertFalse(truncated)
        self.assertGreater(len(rows), 2)
        catalog = _catalog(device="cuda:0")
        shared.locate(image, catalog=catalog)
        self.assertEqual(set(catalog["model"].devices), {"cuda:0"})
        with self.assertRaisesRegex(shared.ExperimentalDetectorUnavailable, "EXPERIMENTAL_TILE_LIMIT"):
            shared.locate(np.full((2000, 2000, 3), 255, np.uint8), catalog=_catalog(max_tiles=10))
        with self.assertRaisesRegex(shared.ExperimentalDetectorUnavailable, "EXPERIMENTAL_ENVELOPE_INVALID"):
            shared.locate(image, catalog=_catalog(device="tpu"))
        self.assertEqual(len(shared.tile_positions(2000, 2000, dual_phase=True, max_tiles=5000)), 202)
        self.assertEqual(len(shared.tile_positions(2000, 2000, dual_phase=True, max_tiles=150)), 121)

    def test_detector_scale_runs_on_a_resampled_view_and_maps_boxes_back(self):
        seen = {}

        def fake_profile(rgb, catalog, classes):
            seen["shape"] = rgb.shape
            return ({"bbox": (20.0, 40.0, 60.0, 80.0), "tile_origin": (0, 192), "class_id": 3, "score": .9,
                     "localization_observations": ({"bbox": (22.0, 40.0, 62.0, 80.0)},)},), False

        with patch.object(multiclass, "verify_artifacts", return_value={3: ("Outlet", "x")}), \
                patch.object(multiclass, "_model", return_value=object()), \
                patch.object(multiclass, "model_class_groups", return_value={}), \
                patch.object(multiclass, "_locate_profile", side_effect=fake_profile):
            rows, truncated = multiclass.locate(np.zeros((100, 150, 3), np.uint8), {"detector_scale": 2})
        self.assertEqual(seen["shape"], (200, 300, 3))
        self.assertEqual(rows[0]["bbox"], (10.0, 20.0, 30.0, 40.0))
        self.assertEqual(rows[0]["tile_origin"], (0.0, 96.0))
        self.assertEqual(rows[0]["localization_observations"][0]["bbox"], (11.0, 20.0, 31.0, 40.0))
        self.assertFalse(truncated)


class ScanCleanupTests(_DefaultSettings):
    def _shadowed_page(self):
        # Light paper with a strong left-to-right shadow and thin blue-ish ink lines.
        gradient = np.linspace(250, 120, 400, dtype=np.float32)[None, :, None]
        page = np.repeat(np.repeat(gradient, 300, axis=0), 3, axis=2)
        page[:, :, 2] = np.minimum(page[:, :, 2] + 5, 255)
        page[100:103, 20:380] = (40, 40, 150)
        page[200:203, 20:380] = (40, 40, 150)
        return page.astype(np.uint8)

    def test_flatten_evens_out_lighting_but_keeps_ink(self):
        page = self._shadowed_page()
        flat = scan_cleanup.flatten_illumination(page)
        paper = np.r_[0:90, 110:190, 210:300]
        self.assertLess(flat[paper].mean(axis=2).std(), page[paper].mean(axis=2).std() / 4)
        self.assertLess(flat[101, 20:380].mean(), flat[50, 20:380].mean() - 60)
        self.assertEqual((flat.shape, flat.dtype), (page.shape, np.uint8))

    def test_channel_selection_picks_the_clearest_channel_and_stays_rgb(self):
        page = np.full((50, 50, 3), 230, np.uint8)
        page[20:23, :, 0] = 30          # ink clearest in red
        page[20:23, :, 1:] = 200
        chosen = scan_cleanup.best_contrast_channel(page)
        self.assertEqual(chosen.shape, (50, 50, 3))
        self.assertTrue((chosen[21, :, 0] == 30).all() and (chosen[:, :, 0] == chosen[:, :, 2]).all())

    def test_steps_parse_and_cleanup_enters_the_hash_only_when_used(self):
        self.assertEqual(scan_cleanup.parse(""), ())
        self.assertEqual(scan_cleanup.parse("flatten+channel"), ("flatten", "channel"))
        for bad in ("sharpen", "flatten+flatten"):
            with self.assertRaises(ValueError):
                scan_cleanup.parse(bad)
        with self.assertRaises(shared.ExperimentalDetectorUnavailable):
            multiclass.envelope({"cleanup": "sharpen"})
        changes = multiclass._envelope_changes(multiclass.envelope({"cleanup": "flatten"}))
        self.assertEqual(changes, {"cleanup": "flatten", "cleanup_version": scan_cleanup.VERSION})
