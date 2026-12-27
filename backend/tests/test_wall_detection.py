import json
import math
import unittest
from dataclasses import FrozenInstanceError, replace
from unittest.mock import MagicMock, patch

import cv2
import numpy as np

from app.ai.preprocessing.config import PreprocessingParameters
from app.ai.preprocessing.pipeline import preprocess_image
from app.ai.wall_detection.config import (
    WallDetectionConfigurationError,
    WallDetectionError,
    WallDetectionParameters,
)
from app.ai.wall_detection.results import ERROR_MESSAGES, PixelPoint, WallLineCandidate
from app.ai.wall_detection.detector import detect_wall_lines
from app.ai.wall_detection.strokes import (
    _thin_connected_strokes, _is_repeated_grid_member, _has_compact_parallel_bars, _consolidate_wall_segments,
)
from app.ai.wall_detection.paired_bands import _without_detached_enclosing_bands


def binary_canvas(width=256, height=192):
    return np.full((height, width), 255, dtype=np.uint8)


def prototype_parameters(**overrides):
    values = {
        "hough_vote_threshold": 10,
        "minimum_line_length": 20,
        "maximum_line_gap": 3,
    }
    values.update(overrides)
    return WallDetectionParameters(**values)


def g3_result(width=64, height=48):
    rgb = np.full((height, width, 3), 255, dtype=np.uint8)
    cv2.line(rgb, (5, height // 2), (width - 6, height // 2), (0, 0, 0), 2)
    return preprocess_image(
        rgb,
        parameters=PreprocessingParameters(gaussian_blur_enabled=False),
    )


class WallDetectionConfigurationTests(unittest.TestCase):
    def assert_invalid(self, **values):
        with self.assertRaises(WallDetectionConfigurationError) as caught:
            WallDetectionParameters(**values)
        self.assertIsInstance(caught.exception, WallDetectionError)
        self.assertEqual(caught.exception.code, "INVALID_CONFIGURATION")
        self.assertEqual(str(caught.exception), ERROR_MESSAGES["INVALID_CONFIGURATION"])

    def test_defaults_are_centralized_and_frozen(self):
        parameters = WallDetectionParameters()
        self.assertEqual(parameters.canny_low_threshold, 50)
        self.assertEqual(parameters.canny_high_threshold, 200)
        self.assertEqual(parameters.canny_aperture_size, 3)
        self.assertEqual(parameters.hough_rho, 1.0)
        self.assertEqual(parameters.hough_theta_degrees, 1.0)
        self.assertEqual(parameters.hough_vote_threshold, 50)
        self.assertEqual(parameters.minimum_line_length, 50)
        self.assertEqual(parameters.maximum_line_gap, 10)
        self.assertEqual(parameters.maximum_candidates, 2000)
        with self.assertRaises(FrozenInstanceError):
            parameters.maximum_candidates = 5

    def test_valid_overrides_and_mapping_work(self):
        parameters = WallDetectionParameters.from_mapping(
            {
                "canny_low_threshold": 10,
                "canny_high_threshold": 20,
                "canny_aperture_size": 7,
                "hough_rho": 0.5,
                "hough_theta_degrees": 180,
                "hough_vote_threshold": 1,
                "minimum_line_length": 0,
                "maximum_line_gap": 0.25,
                "maximum_candidates": 1,
            }
        )
        self.assertEqual(parameters.canny_aperture_size, 7)
        self.assertEqual(parameters.maximum_line_gap, 0.25)

    def test_invalid_canny_thresholds_fail_safely(self):
        cases = (
            {"canny_low_threshold": True},
            {"canny_low_threshold": -1},
            {"canny_high_threshold": 256},
            {"canny_low_threshold": 200, "canny_high_threshold": 200},
            {"canny_low_threshold": 201, "canny_high_threshold": 200},
        )
        for values in cases:
            with self.subTest(values=values):
                self.assert_invalid(**values)

    def test_invalid_apertures_fail_safely(self):
        for value in (True, 0, 1, 4, 9):
            with self.subTest(value=value):
                self.assert_invalid(canny_aperture_size=value)

    def test_invalid_rho_and_theta_fail_safely(self):
        for name, values in (
            ("hough_rho", (True, 0, -1, float("nan"), float("inf"))),
            ("hough_theta_degrees", (True, 0, -1, 181, float("nan"), float("inf"))),
        ):
            for value in values:
                with self.subTest(name=name, value=value):
                    self.assert_invalid(**{name: value})

    def test_invalid_vote_candidate_length_and_gap_fail_safely(self):
        for name in ("hough_vote_threshold", "maximum_candidates"):
            for value in (True, 0, -1, 1.5):
                with self.subTest(name=name, value=value):
                    self.assert_invalid(**{name: value})
        for name in ("minimum_line_length", "maximum_line_gap"):
            for value in (True, -1, float("nan"), float("inf"), "10"):
                with self.subTest(name=name, value=value):
                    self.assert_invalid(**{name: value})

    def test_unknown_fields_are_rejected_without_private_values(self):
        self.assert_invalid(private_path="C:/secret/floor.png")
        with self.assertRaises(WallDetectionConfigurationError) as caught:
            WallDetectionParameters.from_mapping({"unknown": "private"})
        self.assertNotIn("private", str(caught.exception))


class WallDetectionInputTests(unittest.TestCase):
    def assert_error(self, code, callable_object):
        with self.assertRaises(WallDetectionError) as caught:
            callable_object()
        self.assertEqual(caught.exception.code, code)
        self.assertEqual(str(caught.exception), ERROR_MESSAGES[code])

    def test_valid_direct_array_and_g3_result_are_accepted(self):
        direct = binary_canvas(64, 48)
        cv2.line(direct, (5, 24), (58, 24), 0, 2)
        direct_result = detect_wall_lines(direct, parameters=prototype_parameters())
        processed_result = detect_wall_lines(g3_result(), parameters=prototype_parameters())
        self.assertEqual(direct_result.coordinate_space.width, 64)
        self.assertEqual(processed_result.coordinate_space.height, 48)
        self.assertGreater(len(direct_result.candidates), 0)
        self.assertGreater(len(processed_result.candidates), 0)

    def test_invalid_array_types_shapes_and_dtypes_fail(self):
        cases = (
            (np.empty((0, 10), dtype=np.uint8), "INVALID_DTYPE_OR_SHAPE"),
            (np.zeros((10, 10, 3), dtype=np.uint8), "INVALID_DTYPE_OR_SHAPE"),
            (np.zeros((10, 10), dtype=np.float32), "INVALID_DTYPE_OR_SHAPE"),
            (np.zeros((10, 10), dtype=bool), "INVALID_DTYPE_OR_SHAPE"),
            (np.zeros((1, 4097), dtype=np.uint8), "UNSAFE_DIMENSIONS"),
        )
        for value, code in cases:
            with self.subTest(code=code):
                self.assert_error(code, lambda item=value: detect_wall_lines(item))

    def test_nonarray_and_nonbinary_values_fail(self):
        self.assert_error("INVALID_PROCESSED_IMAGE_RESULT", lambda: detect_wall_lines([[0, 255]]))
        image = binary_canvas(4, 4)
        image[0, 0] = 127
        self.assert_error("NONBINARY_IMAGE", lambda: detect_wall_lines(image))

    def test_invalid_parameter_object_fails_safely(self):
        self.assert_error(
            "INVALID_CONFIGURATION",
            lambda: detect_wall_lines(binary_canvas(), parameters=0),
        )

    def test_mismatched_g3_dimensions_fail(self):
        processed = g3_result()
        self.assert_error(
            "INVALID_PROCESSED_IMAGE_RESULT",
            lambda: detect_wall_lines(replace(processed, width=processed.width + 1)),
        )

    def test_input_remains_byte_for_byte_unchanged(self):
        image = binary_canvas()
        cv2.line(image, (10, 10), (200, 100), 0, 2)
        before = image.tobytes()
        detect_wall_lines(image, parameters=prototype_parameters())
        self.assertEqual(image.tobytes(), before)

    def test_detector_uses_only_g3_thresholded_array(self):
        processed = g3_result()
        with patch("app.ai.wall_detection.detector.cv2.Canny", return_value=np.zeros_like(processed.thresholded)) as canny, patch(
            "app.ai.wall_detection.detector.cv2.HoughLinesP",
            return_value=None,
        ):
            detect_wall_lines(processed)
        np.testing.assert_array_equal(canny.call_args.args[0], processed.thresholded)
        self.assertFalse(np.shares_memory(canny.call_args.args[0], processed.thresholded))


class WallDetectionBehaviorTests(unittest.TestCase):
    def detect(self, image):
        return detect_wall_lines(image, parameters=prototype_parameters())

    def test_horizontal_line_produces_horizontal_candidate(self):
        image = binary_canvas()
        cv2.line(image, (20, 60), (220, 60), 0, 2)
        result = self.detect(image)
        self.assertTrue(any(candidate.angle_degrees == 0.0 for candidate in result.candidates))

    def test_vertical_line_produces_vertical_candidate(self):
        image = binary_canvas()
        cv2.line(image, (100, 20), (100, 170), 0, 2)
        result = self.detect(image)
        self.assertTrue(any(candidate.angle_degrees == 90.0 for candidate in result.candidates))

    def test_diagonal_line_produces_diagonal_candidate(self):
        image = binary_canvas()
        cv2.line(image, (20, 20), (170, 170), 0, 2)
        result = self.detect(image)
        self.assertTrue(any(40 <= candidate.angle_degrees <= 50 for candidate in result.candidates))

    def test_mixed_synthetic_floor_plan_lines(self):
        image = binary_canvas()
        cv2.rectangle(image, (20, 20), (220, 160), 0, 2)
        cv2.line(image, (120, 20), (120, 160), 0, 2)
        result = self.detect(image)
        angles = {candidate.angle_degrees for candidate in result.candidates}
        self.assertIn(0.0, angles)
        self.assertIn(90.0, angles)

    def test_all_white_and_all_black_are_valid_empty_results(self):
        for value in (0, 255):
            with self.subTest(value=value):
                result = detect_wall_lines(np.full((20, 30), value, dtype=np.uint8))
                self.assertEqual(result.candidates, ())
                self.assertFalse(result.truncated)

    def test_seeded_noise_is_deterministic(self):
        rng = np.random.default_rng(20260827)
        image = np.where(rng.random((96, 128)) > 0.9, 0, 255).astype(np.uint8)
        parameters = prototype_parameters(maximum_candidates=25)
        first = detect_wall_lines(image, parameters=parameters)
        second = detect_wall_lines(image, parameters=parameters)
        self.assertEqual(first, second)

    def test_hough_none_and_empty_array_return_empty_result(self):
        image = binary_canvas(20, 20)
        image[5:15, 5:15] = 0
        for output in (None, np.empty((0, 1, 4), dtype=np.int32)):
            with self.subTest(output=output), patch(
                "app.ai.wall_detection.detector.cv2.HoughLinesP",
                return_value=output,
            ):
                result = detect_wall_lines(image)
                self.assertEqual(result.candidates, ())
                self.assertFalse(result.truncated)

    def test_opencv_exceptions_are_sanitized(self):
        image = binary_canvas(20, 20)
        image[5:15, 5:15] = 0
        cases = (
            ("cv2.Canny", "EDGE_DETECTION_FAILED"),
            ("cv2.HoughLinesP", "HOUGH_DETECTION_FAILED"),
        )
        for target, code in cases:
            with self.subTest(code=code), patch(
                f"app.ai.wall_detection.detector.{target}",
                side_effect=RuntimeError("private OpenCV array detail"),
            ):
                with self.assertRaises(WallDetectionError) as caught:
                    detect_wall_lines(image)
                self.assertEqual(caught.exception.code, code)
                self.assertNotIn("private", str(caught.exception))

    def test_malformed_and_out_of_bounds_hough_results_fail_safely(self):
        image = binary_canvas(50, 40)
        image[5:15, 5:15] = 0
        cases = (
            ([1, 2, 3, 4], "MALFORMED_OPENCV_RESULT"),
            (np.array([[[1.5, 2, 3, 4]]]), "MALFORMED_OPENCV_RESULT"),
            (np.array([[[1, 2, 3]]], dtype=np.int32), "MALFORMED_OPENCV_RESULT"),
            (np.array([[[1, 2, 50, 4]]], dtype=np.int32), "INVALID_COORDINATES"),
        )
        for output, code in cases:
            with self.subTest(code=code), patch(
                "app.ai.wall_detection.detector.cv2.HoughLinesP",
                return_value=output,
            ):
                with self.assertRaises(WallDetectionError) as caught:
                    detect_wall_lines(image)
                self.assertEqual(caught.exception.code, code)


class WallDetectionDeterminismTests(unittest.TestCase):
    def setUp(self):
        self.image = binary_canvas(256, 192)
        self.image[5:15, 5:15] = 0
        self.unordered = np.array(
            [
                [[220, 35, 20, 35]],
                [[30, 30, 10, 10]],
                [[20, 35, 220, 35]],
                [[5, 90, 5, 10]],
                [[10, 30, 30, 10]],
            ],
            dtype=np.int32,
        )

    def mocked_result(self, lines=None, maximum_candidates=2000):
        with patch(
            "app.ai.wall_detection.detector.cv2.HoughLinesP",
            return_value=self.unordered if lines is None else lines,
        ):
            return detect_wall_lines(
                self.image,
                parameters=WallDetectionParameters(maximum_candidates=maximum_candidates),
            )

    def test_canonicalization_duplicate_removal_sorting_and_ids(self):
        result = self.mocked_result()
        endpoints = [
            (item.start.x, item.start.y, item.end.x, item.end.y)
            for item in result.candidates
        ]
        self.assertEqual(
            endpoints,
            [(5, 10, 5, 90), (10, 10, 30, 30), (30, 10, 10, 30), (20, 35, 220, 35)],
        )
        self.assertEqual([item.candidate_id for item in result.candidates], [1, 2, 3, 4])

    def test_lengths_angles_and_numeric_types_are_stable(self):
        result = self.mocked_result()
        expected = ((80.0, 90.0), (28.284271, 45.0), (28.284271, 135.0), (200.0, 0.0))
        self.assertEqual(
            tuple((item.length_pixels, item.angle_degrees) for item in result.candidates),
            expected,
        )
        for candidate in result.candidates:
            self.assertIs(type(candidate.candidate_id), int)
            self.assertIs(type(candidate.start.x), int)
            self.assertIs(type(candidate.length_pixels), float)
            self.assertIs(type(candidate.angle_degrees), float)

    def test_exact_documented_dictionary_and_json_structure(self):
        result = self.mocked_result(lines=np.array([[[220, 35, 20, 35]]], dtype=np.int32))
        expected = {
            "coordinate_space": {
                "unit": "pixel",
                "origin": "top_left",
                "x_direction": "right",
                "y_direction": "down",
                "width": 256,
                "height": 192,
            },
            "algorithm": "probabilistic_hough",
            "truncated": False,
            "candidates": [
                {
                    "candidate_id": 1,
                    "start": {"x": 20, "y": 35},
                    "end": {"x": 220, "y": 35},
                    "length_pixels": 200.0,
                    "angle_degrees": 0.0,
                }
            ],
        }
        self.assertEqual(result.to_dict(), expected)
        self.assertEqual(json.loads(json.dumps(result.to_dict())), expected)

    def test_repeated_unordered_results_are_identical(self):
        self.assertEqual(self.mocked_result(), self.mocked_result())

    def test_results_below_and_above_limit_report_truncation(self):
        below = self.mocked_result(maximum_candidates=4)
        above = self.mocked_result(maximum_candidates=2)
        self.assertFalse(below.truncated)
        self.assertEqual(len(below.candidates), 4)
        self.assertTrue(above.truncated)
        self.assertEqual(len(above.candidates), 2)
        self.assertEqual(
            tuple((item.start.x, item.start.y) for item in above.candidates),
            ((5, 10), (10, 10)),
        )

    def test_result_types_are_immutable(self):
        point = PixelPoint(1, 2)
        candidate = WallLineCandidate(1, point, PixelPoint(3, 4), math.sqrt(8), 45.0)
        with self.assertRaises(FrozenInstanceError):
            point.x = 9
        with self.assertRaises(FrozenInstanceError):
            candidate.candidate_id = 2


class WallDetectionIsolationTests(unittest.TestCase):
    def test_detection_reads_and_writes_no_files(self):
        image = binary_canvas(20, 20)
        image[5:15, 5:15] = 0
        with patch("builtins.open", side_effect=AssertionError("filesystem access")):
            result = detect_wall_lines(image)
        self.assertEqual(result.algorithm, "probabilistic_hough")

    def test_detector_has_no_http_database_or_job_state_dependency(self):
        import app.ai.wall_detection.detector as detector

        source = detector.__dict__
        self.assertNotIn("Session", source)
        self.assertNotIn("ProcessingJob", source)
        self.assertNotIn("FastAPI", source)
        self.assertNotIn("Path", source)
        job = MagicMock(status="processing", progress=25)
        image = binary_canvas(20, 20)
        result = detect_wall_lines(image)
        self.assertEqual(result.candidates, ())
        self.assertEqual(job.status, "processing")
        self.assertEqual(job.progress, 25)

    def test_no_debug_preview_or_drawing_is_created(self):
        image = binary_canvas(20, 20)
        image[5:15, 5:15] = 0
        with patch.object(cv2, "line", side_effect=AssertionError("drawing")), patch.object(
            cv2,
            "imwrite",
            side_effect=AssertionError("preview"),
        ):
            detect_wall_lines(image)


class StructuralWallDetectionTests(unittest.TestCase):
    def test_detached_enclosing_rules_removed_without_changing_observed_walls(self):
        for scale, angle in ((1, 0), (2, 0), (1, 6), (2, 6)):
            with self.subTest(scale=scale, angle=angle):
                image = self.outlined_lighting_plan()
                image[370:395] = 255
                for y in (12, 18, 382, 388):
                    cv2.line(image, (20, y), (480, y), 0, 1)
                # A free-standing hollow wall has no junction; it must survive.
                for x in (140, 146):
                    cv2.line(image, (x, 110), (x, 260), 0, 1)
                image = cv2.copyMakeBorder(image, 50, 50, 50, 50, cv2.BORDER_CONSTANT, value=255)
                rotation = cv2.getRotationMatrix2D((300, 250), angle, 1)
                image = cv2.warpAffine(image, rotation, (600, 500), borderValue=255)
                _, image = cv2.threshold(image, 127, 255, cv2.THRESH_BINARY)
                if scale != 1:
                    image = cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)
                before = image.copy()
                parameters = WallDetectionParameters(structural_mode=True,
                    minimum_line_length=24 * scale, maximum_line_gap=6 * scale)
                with patch('app.ai.wall_detection.outlines._without_detached_enclosing_bands',
                           side_effect=lambda pairs: pairs):
                    baseline = detect_wall_lines(image, parameters=parameters)
                result = detect_wall_lines(image, parameters=parameters)
                inverse = cv2.invertAffineTransform(rotation)

                def midpoint(wall):
                    return inverse @ np.array([(wall.start.x + wall.end.x) / (2 * scale),
                                               (wall.start.y + wall.end.y) / (2 * scale), 1]) - 50

                def is_frame(wall):
                    return min(abs(midpoint(wall)[1] - y) for y in (15, 385)) < 6

                self.assertGreaterEqual(sum(is_frame(wall) for wall in baseline.candidates), 2)
                self.assertFalse(any(is_frame(wall) for wall in result.candidates))
                expected = [replace(wall, candidate_id=0) for wall in baseline.candidates if not is_frame(wall)]
                actual = [replace(wall, candidate_id=0) for wall in result.candidates]
                self.assertEqual(actual, expected)
                self.assertTrue(any(abs(midpoint(wall)[0] - 143) < 6 for wall in result.candidates))
                np.testing.assert_array_equal(image, before)

    def test_enclosure_evidence_preserves_single_detached_band_and_joined_outer_walls(self):
        network = [(((40, 40), (460, 40)), 7), (((40, 360), (460, 360)), 7),
                   (((40, 40), (40, 360)), 7), (((460, 40), (460, 360)), 7)]
        top, bottom = (((20, 15), (480, 15)), 7), (((20, 385), (480, 385)), 7)
        self.assertEqual(_without_detached_enclosing_bands(network + [top]), network + [top])
        self.assertEqual(_without_detached_enclosing_bands(network + [top, bottom]), network)
        closed_outer = [(((20, 15), (20, 385)), 7), (((480, 15), (480, 385)), 7)]
        joined = network + [top, bottom] + closed_outer
        self.assertEqual(_without_detached_enclosing_bands(joined), joined)
        dense = network * 129
        self.assertIs(_without_detached_enclosing_bands(dense), dense)

    @staticmethod
    def outlined_lighting_plan(scale=1):
        image = binary_canvas(500, 400)
        cv2.rectangle(image, (40, 40), (460, 360), 0, 1)
        cv2.rectangle(image, (46, 46), (454, 354), 0, 1)
        for x in (244, 250):
            cv2.line(image, (x, 46), (x, 354), 0, 1)
        for y in (120, 200, 280):
            cv2.line(image, (280, y), (425, y), 0, 3)
            for x in (280, 355, 425):
                cv2.rectangle(image, (x - 4, y - 12), (x + 4, y + 12), 0, 1)
        cv2.line(image, (280, 120), (280, 280), 0, 3)
        cv2.line(image, (430, 120), (430, 335), 0, 3)
        cv2.line(image, (60, 380), (440, 380), 0, 3)
        if scale != 1:
            image = cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_NEAREST)
        return image

    def test_outlined_walls_survive_bolder_connected_circuits_and_fixtures(self):
        for scale in (1, 2):
            with self.subTest(scale=scale):
                image = self.outlined_lighting_plan(scale)
                before = image.copy()
                result = detect_wall_lines(image, parameters=WallDetectionParameters(
                    structural_mode=True, minimum_line_length=24 * scale, maximum_line_gap=6 * scale))
                self.assertGreaterEqual(len(result.candidates), 5)
                for wall in result.candidates:
                    horizontal = abs(wall.start.y - wall.end.y) <= 3 * scale
                    if horizontal:
                        self.assertTrue(min(abs(wall.start.y / scale - y) for y in (43, 357)) < 10)
                    else:
                        self.assertTrue(min(abs(wall.start.x / scale - x) for x in (43, 247, 457)) < 10)
                np.testing.assert_array_equal(image, before)

    def test_outlined_wall_style_does_not_bridge_a_door_opening(self):
        image = self.outlined_lighting_plan()
        image[180:221, 239:256] = 255
        result = detect_wall_lines(image, parameters=WallDetectionParameters(
            structural_mode=True, minimum_line_length=24, maximum_line_gap=6))
        partition = [w for w in result.candidates if abs(w.start.x - 247) < 5 and abs(w.end.x - 247) < 5]
        self.assertGreaterEqual(len(partition), 2)
        self.assertFalse(any(min(w.start.y, w.end.y) < 180 and max(w.start.y, w.end.y) > 220 for w in partition))

    def test_rotated_outlined_walls_exclude_connected_circuits(self):
        image = self.outlined_lighting_plan()
        rotation = cv2.getRotationMatrix2D((250, 200), 6, 1)
        rotated = cv2.warpAffine(image, rotation, (500, 400), borderValue=255)
        _, rotated = cv2.threshold(rotated, 127, 255, cv2.THRESH_BINARY)
        before = rotated.copy()
        result = detect_wall_lines(rotated, parameters=WallDetectionParameters(
            structural_mode=True, minimum_line_length=24, maximum_line_gap=6))
        self.assertGreaterEqual(len(result.candidates), 5)
        inverse = cv2.invertAffineTransform(rotation)
        for wall in result.candidates:
            midpoint = inverse @ np.array([(wall.start.x + wall.end.x) / 2,
                                          (wall.start.y + wall.end.y) / 2, 1])
            self.assertLess(min(*(abs(midpoint[0] - x) for x in (43, 247, 457)),
                                *(abs(midpoint[1] - y) for y in (43, 357))), 10)
        np.testing.assert_array_equal(rotated, before)

    def test_outline_hough_failure_uses_safe_error_contract(self):
        with patch('app.ai.wall_detection.detector.cv2.HoughLinesP', side_effect=RuntimeError('private detail')):
            with self.assertRaises(WallDetectionError) as caught:
                detect_wall_lines(self.outlined_lighting_plan(), parameters=WallDetectionParameters(structural_mode=True))
        self.assertEqual(caught.exception.code, 'HOUGH_DETECTION_FAILED')
        self.assertNotIn('private detail', str(caught.exception))

    def test_outline_hough_malformed_result_is_rejected(self):
        with patch('app.ai.wall_detection.detector.cv2.HoughLinesP', return_value=np.array([[[1, 2, 3]]])):
            with self.assertRaises(WallDetectionError) as caught:
                detect_wall_lines(self.outlined_lighting_plan(), parameters=WallDetectionParameters(structural_mode=True))
        self.assertEqual(caught.exception.code, 'MALFORMED_OPENCV_RESULT')

    def test_broad_solid_structure_is_retained_with_outline_walls(self):
        image = self.outlined_lighting_plan()
        cv2.line(image, (170, 46), (170, 354), 0, 6)
        result = detect_wall_lines(image, parameters=WallDetectionParameters(
            structural_mode=True, minimum_line_length=24, maximum_line_gap=6))
        self.assertTrue(any(abs(w.start.x - 170) < 5 and abs(w.end.x - 170) < 5
                            and w.length_pixels > 200 for w in result.candidates))

    def test_two_pixel_circuit_beside_perimeter_does_not_form_a_false_wall_pair(self):
        image = self.outlined_lighting_plan()
        image[260:351, 440:442] = 0
        result = detect_wall_lines(image, parameters=WallDetectionParameters(
            structural_mode=True, minimum_line_length=24, maximum_line_gap=6))
        self.assertFalse(any(443 < w.start.x < 452 and 443 < w.end.x < 452
                             and w.length_pixels > 40 for w in result.candidates))

    def test_compact_bar_glyph_filter_preserves_plain_and_outlined_short_walls(self):
        image = np.full((1000, 1000), 255, dtype=np.uint8)
        cv2.rectangle(image, (290, 300), (310, 380), 0, -1)
        segment = (300, 300, 300, 380, 40)
        self.assertFalse(_has_compact_parallel_bars(segment, image))
        for x in (275, 282, 318, 325):
            cv2.line(image, (x, 300), (x, 380), 0, 2)
        before = image.copy()
        self.assertTrue(_has_compact_parallel_bars(segment, image))
        self.assertFalse(_has_compact_parallel_bars((300, 300, 300, 800, 40), image))
        np.testing.assert_array_equal(image, before)
        outlined = np.full_like(image, 255)
        cv2.rectangle(outlined, (290, 300), (310, 380), 0, 2)
        self.assertFalse(_has_compact_parallel_bars(segment, outlined))

    def test_faint_continuity_extends_existing_wall_without_new_candidates_or_gap_crossing(self):
        primary = np.full((500, 500), 255, dtype=np.uint8)
        cv2.line(primary, (100, 100), (100, 300), 0, 10)
        continuity = primary.copy()
        cv2.line(continuity, (100, 100), (100, 330), 0, 10)
        cv2.line(continuity, (100, 355), (100, 450), 0, 10)
        cv2.line(continuity, (350, 100), (350, 450), 0, 10)
        before = continuity.copy()
        parameters = WallDetectionParameters(structural_mode=True, minimum_line_length=24, maximum_line_gap=6)
        baseline = detect_wall_lines(primary, parameters=parameters)
        recovered = detect_wall_lines(primary, parameters=parameters, continuity_source=continuity)
        self.assertEqual(len(recovered.candidates), len(baseline.candidates))
        self.assertGreater(max(w.end.y for w in recovered.candidates), 320)
        self.assertLess(max(w.end.y for w in recovered.candidates), 340)
        self.assertTrue(all(abs(w.start.x - 100) < 10 for w in recovered.candidates))
        np.testing.assert_array_equal(continuity, before)

    def test_outlined_faint_paired_tail_recovers_only_existing_band_until_real_opening(self):
        primary = self.outlined_lighting_plan()
        primary[300:355,240:254] = 255
        continuity = self.outlined_lighting_plan()
        # Additional paired strokes in the permissive mask cannot seed a wall.
        for x in (140,146):
            cv2.line(continuity, (x,100), (x,260), 0, 1)
        before_primary, before_continuity = primary.copy(), continuity.copy()
        parameters = WallDetectionParameters(structural_mode=True, minimum_line_length=24, maximum_line_gap=6)
        recovered = detect_wall_lines(primary, parameters=parameters, continuity_source=continuity)
        partition = [w for w in recovered.candidates if abs(w.start.x-247)<5 and abs(w.end.x-247)<5]
        self.assertTrue(any(w.end.y >= 345 for w in partition))
        self.assertFalse(any(abs(w.start.x-143)<5 and abs(w.end.x-143)<5 for w in recovered.candidates))
        continuity[315:336,240:254] = 255
        opened = detect_wall_lines(primary, parameters=parameters, continuity_source=continuity)
        partition = [w for w in opened.candidates if abs(w.start.x-247)<5 and abs(w.end.x-247)<5]
        self.assertTrue(partition)
        self.assertTrue(all(w.end.y < 325 for w in partition))
        np.testing.assert_array_equal(primary, before_primary)
        expected = before_continuity.copy(); expected[315:336,240:254] = 255
        np.testing.assert_array_equal(continuity, expected)

    def test_single_outline_scan_dropout_keeps_wall_but_two_edge_opening_stays_open(self):
        for scale,angle in ((1,0),(2,0),(1,6),(2,6)):
            with self.subTest(scale=scale, angle=angle):
                parameters = WallDetectionParameters(structural_mode=True, minimum_line_length=24*scale,
                                                     maximum_line_gap=6*scale)
                source = self.outlined_lighting_plan(); source[160:201,243:246] = 255
                rotation = cv2.getRotationMatrix2D((250,200),angle,1)
                inverse = cv2.invertAffineTransform(rotation)

                def transformed(image):
                    image = cv2.warpAffine(image,rotation,(500,400),borderValue=255)
                    _,image = cv2.threshold(image,127,255,cv2.THRESH_BINARY)
                    return cv2.resize(image,None,fx=scale,fy=scale,interpolation=cv2.INTER_NEAREST)

                def coordinates(wall):
                    return (inverse @ np.array([wall.start.x/scale,wall.start.y/scale,1]),
                            inverse @ np.array([wall.end.x/scale,wall.end.y/scale,1]))

                image = transformed(source); before = image.copy()
                result = detect_wall_lines(image,parameters=parameters)
                walls = [coordinates(w) for w in result.candidates]
                partition = [(a,b) for a,b in walls if abs(a[0]-247)<5 and abs(b[0]-247)<5]
                self.assertTrue(any(a[1] < 120 and b[1] > 250 for a,b in partition))
                self.assertFalse(any(abs(a[1]-200)<5 and abs(b[1]-200)<5 and abs(b[0]-a[0])>80
                                     for a,b in walls))
                np.testing.assert_array_equal(image,before)
                source[160:201,248:252] = 255
                opened = detect_wall_lines(transformed(source),parameters=parameters)
                partition = [(a,b) for a,b in map(coordinates,opened.candidates)
                             if abs(a[0]-247)<5 and abs(b[0]-247)<5]
                self.assertFalse(any(a[1] < 160 and b[1] > 200 for a,b in partition))

    def test_paired_recovery_preserves_hough_votes_and_unrelated_panel_geometry(self):
        source = self.outlined_lighting_plan()
        source[300:355,240:254] = 255
        cv2.rectangle(source,(285,315),(315,335),0,-1)
        continuity = source.copy()
        for x in (244,250):
            cv2.line(continuity,(x,300),(x,354),0,1)
        parameters = WallDetectionParameters(structural_mode=True,minimum_line_length=24,maximum_line_gap=6)
        original_hough = cv2.HoughLinesP
        votes = []

        def capture(image,*args,**kwargs):
            votes.append(image.copy())
            return original_hough(image,*args,**kwargs)

        with patch('app.ai.wall_detection.detector.cv2.HoughLinesP',side_effect=capture):
            with patch('app.ai.wall_detection.outlines._recover_paired_band_ends',return_value=[]):
                baseline = detect_wall_lines(source,parameters=parameters,continuity_source=continuity)
            recovered = detect_wall_lines(source,parameters=parameters,continuity_source=continuity)
        self.assertEqual(len(votes),4)
        np.testing.assert_array_equal(votes[0],votes[2])
        np.testing.assert_array_equal(votes[1],votes[3])

        def unrelated(result):
            return {(w.start.x,w.start.y,w.end.x,w.end.y,w.estimated_thickness_pixels)
                    for w in result.candidates
                    if not (abs(w.start.x-247)<5 and abs(w.end.x-247)<5)}

        def contains(a,b):
            start,end = np.asarray(a[:2]),np.asarray(a[2:4])
            axis = (end-start)/np.linalg.norm(end-start)
            normal = np.array([-axis[1],axis[0]])
            points = (np.asarray(b[:2]),np.asarray(b[2:4]))
            projections = sorted(float((p-start) @ axis) for p in points)
            return (max(abs(float((p-start) @ normal)) for p in points)<=1
                    and projections[0]>=-1 and projections[1]<=np.linalg.norm(end-start)+1)

        # Collinear observed extensions may join fragments, but cannot remove
        # their geometry or introduce a panel line on an unrelated axis.
        old,new = unrelated(baseline),unrelated(recovered)
        self.assertTrue(all(any(contains(a,b) for a in new) for b in old))
        self.assertTrue(all(any(contains(a,b) or contains(b,a) for b in old) for a in new))

    def test_continuity_shape_mismatch_is_rejected(self):
        with self.assertRaises(WallDetectionError):
            detect_wall_lines(np.full((50, 50), 255, dtype=np.uint8),
                              continuity_source=np.full((40, 50), 255, dtype=np.uint8))

    def test_repeated_grid_filter_requires_bilateral_periodic_evidence(self):
        image = np.full((500, 500), 255, dtype=np.uint8)
        for x in range(100, 401, 50):
            cv2.line(image, (x, 40), (x, 460), 0, 2)
        cv2.line(image, (250, 40), (250, 460), 0, 7)
        # Repeated partitions without transverse grid evidence must survive.
        self.assertFalse(_is_repeated_grid_member((250, 40, 250, 460, 8), image))
        for y in range(80, 450, 50):
            cv2.line(image, (80, y), (420, y), 0, 2)
        original = image.copy()
        self.assertTrue(_is_repeated_grid_member((250, 40, 250, 460, 8), image))
        self.assertFalse(_is_repeated_grid_member((100, 40, 100, 460, 8), image))
        self.assertFalse(_is_repeated_grid_member((280, 40, 280, 460, 8), image))
        np.testing.assert_array_equal(image, original)
        image[:, 398:403] = 255
        self.assertFalse(_is_repeated_grid_member((250, 40, 250, 460, 8), image))

    def test_repeated_grid_filter_handles_scan_pitch_jitter(self):
        image = np.full((500, 500), 255, dtype=np.uint8)
        for x in (94, 143, 194, 250, 296, 346, 403):
            cv2.line(image, (x, 40), (x, 460), 0, 2)
        for y in range(80, 450, 50):
            cv2.line(image, (80, y), (420, y), 0, 2)
        cv2.line(image, (250, 40), (250, 460), 0, 7)
        self.assertTrue(_is_repeated_grid_member((250, 40, 250, 460, 8), image))

    def test_structural_pipeline_excludes_thick_grid_member_but_keeps_perimeter(self):
        image = np.full((500, 500), 255, dtype=np.uint8)
        cv2.rectangle(image, (40, 40), (460, 460), 0, 10)
        for x in range(100, 401, 50):
            cv2.line(image, (x, 45), (x, 455), 0, 2)
        for y in range(80, 450, 50):
            cv2.line(image, (45, y), (455, y), 0, 2)
        cv2.line(image, (250, 40), (250, 460), 0, 7)
        result = detect_wall_lines(image, parameters=WallDetectionParameters(
            structural_mode=True, minimum_line_length=24, maximum_line_gap=6,
        ))
        self.assertGreaterEqual(sum(w.length_pixels > 350 for w in result.candidates), 4)
        self.assertFalse(any(abs(w.start.x - 250) < 10 and abs(w.end.x - 250) < 10
                             and w.length_pixels > 100 for w in result.candidates))

    def test_long_gap_requires_continuous_ink_and_uses_fixed_projection_anchor(self):
        segments = [(80, 50, 150, 50, 8, 70), (20, 50, 70, 50, 8, 50),
                    (170, 50, 210, 50, 8, 40)]
        mask = np.zeros((240, 300), dtype=np.uint8)
        mask[50, 20:211] = 255
        result = _consolidate_wall_segments(segments, 300, 240, 5, mask)
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0][:4], (20, 50, 210, 50))
        mask[50, 151:170] = 0
        self.assertEqual(len(_consolidate_wall_segments(segments, 300, 240, 5, mask)), 2)

    def test_thinning_keeps_variable_width_path_connected_and_input_unchanged(self):
        mask = np.zeros((100, 200), dtype=np.uint8)
        cv2.line(mask, (10, 50), (100, 50), 255, 3)
        cv2.line(mask, (100, 50), (180, 70), 255, 13)
        original = mask.copy()
        skeleton = _thin_connected_strokes(mask)
        count, _ = cv2.connectedComponents(skeleton, 8)
        self.assertEqual(count, 2)  # background plus one connected stroke
        self.assertGreater(np.count_nonzero(skeleton), 150)
        np.testing.assert_array_equal(mask, original)

    def test_thick_fixtures_do_not_erase_thin_connected_walls(self):
        image = binary_canvas(400, 600)
        cv2.rectangle(image, (30, 30), (370, 570), 0, 2)
        cv2.line(image, (110, 30), (110, 570), 0, 2)
        for x in (160, 230, 300):
            for y in (80, 180, 280, 380):
                cv2.rectangle(image, (x, y), (x + 8, y + 38), 0, -1)
        original = image.copy()
        result = detect_wall_lines(image, parameters=WallDetectionParameters(
            structural_mode=True, minimum_line_length=24, maximum_line_gap=6,
        ))
        self.assertGreaterEqual(sum(c.length_pixels > 200 for c in result.candidates), 5)
        self.assertFalse(any(c.length_pixels < 60 for c in result.candidates))
        np.testing.assert_array_equal(image, original)

    def test_thick_walls_detected_and_thin_grids_and_fixtures_rejected(self):
        # 500x400 canvas with thick exterior walls (thickness 10)
        image = binary_canvas(500, 400)
        # Thick exterior walls
        cv2.rectangle(image, (50, 50), (450, 350), 0, 10)
        # Thick interior partition
        cv2.line(image, (250, 50), (250, 350), 0, 10)

        # Dense thin grid lines inside (thickness 1)
        for x in range(60, 240, 20):
            cv2.line(image, (x, 60), (x, 340), 0, 1)
        for y in range(60, 340, 20):
            cv2.line(image, (60, y), (240, y), 0, 1)

        # Thin dashed wiring lines (thickness 1)
        for x in range(270, 430, 15):
            cv2.line(image, (x, 150), (x + 8, 150), 0, 1)

        # Dimension lines outside (thickness 1)
        cv2.line(image, (20, 50), (20, 350), 0, 1)
        cv2.line(image, (15, 50), (25, 50), 0, 1)
        cv2.line(image, (15, 350), (25, 350), 0, 1)

        # Isolated compact column (20x20) and lighting fixture (12x30)
        cv2.rectangle(image, (100, 100), (120, 120), 0, -1)
        cv2.rectangle(image, (320, 100), (350, 112), 0, -1)

        params = WallDetectionParameters(
            structural_mode=True,
            minimum_line_length=40,
            maximum_line_gap=10,
        )
        result = detect_wall_lines(image, parameters=params)
        self.assertEqual(result.algorithm, "structural_stroke_centerline")
        self.assertGreater(len(result.candidates), 0)

        # All detected candidates must have thickness >= 7 (thick walls)
        for c in result.candidates:
            self.assertIsNotNone(c.estimated_thickness_pixels)
            self.assertGreaterEqual(c.estimated_thickness_pixels, 6.0)
            # Centerlines should be near exterior walls or interior partition
            is_exterior_h = (abs(c.start.y - 50) < 15 or abs(c.start.y - 350) < 15)
            is_exterior_v = (abs(c.start.x - 50) < 15 or abs(c.start.x - 450) < 15)
            is_partition_v = abs(c.start.x - 250) < 15
            self.assertTrue(is_exterior_h or is_exterior_v or is_partition_v,
                            f"Unexpected line at ({c.start.x}, {c.start.y}) -> ({c.end.x}, {c.end.y})")

        # Confirm thin grid, dimensions, and fixtures are not detected
        self.assertFalse(any(c.start.x == 20 and c.end.x == 20 for c in result.candidates))

    def test_parallel_edges_consolidated_into_one_centerline(self):
        # A single horizontal wall with thickness 12
        image = binary_canvas(300, 150)
        cv2.line(image, (30, 75), (270, 75), 0, 12)
        params = WallDetectionParameters(structural_mode=True, minimum_line_length=50)
        result = detect_wall_lines(image, parameters=params)

        # Should consolidate into 1 centerline candidate
        self.assertEqual(len(result.candidates), 1)
        wall = result.candidates[0]
        self.assertAlmostEqual(wall.start.y, 75, delta=3)
        self.assertAlmostEqual(wall.end.y, 75, delta=3)
        self.assertEqual(wall.angle_degrees, 0.0)
        self.assertAlmostEqual(wall.estimated_thickness_pixels, 12.0, delta=2.0)

    def test_door_opening_gap_preserved(self):
        # Wall with a 40px door opening
        image = binary_canvas(400, 150)
        cv2.line(image, (30, 75), (160, 75), 0, 10)
        cv2.line(image, (220, 75), (370, 75), 0, 10)
        params = WallDetectionParameters(
            structural_mode=True,
            minimum_line_length=40,
            maximum_line_gap=15, # Gap is 60px, so should NOT bridge across door
        )
        result = detect_wall_lines(image, parameters=params)
        self.assertEqual(len(result.candidates), 2)
        # Verify gap exists between candidates
        c1, c2 = result.candidates
        self.assertLessEqual(min(c1.end.x, c2.end.x), 170)
        self.assertGreaterEqual(max(c1.start.x, c2.start.x), 210)

    def test_diagonal_walls_supported(self):
        image = binary_canvas(300, 300)
        cv2.line(image, (40, 40), (260, 260), 0, 10)
        params = WallDetectionParameters(structural_mode=True, minimum_line_length=50)
        result = detect_wall_lines(image, parameters=params)
        self.assertEqual(len(result.candidates), 1)
        self.assertAlmostEqual(result.candidates[0].angle_degrees, 45.0, delta=2.0)

    def test_collinear_fragments_merged_across_small_broken_scan_gaps(self):
        image = binary_canvas(400, 150)
        # Three segments of the same wall separated by tiny 3px scan gaps
        cv2.line(image, (30, 75), (100, 75), 0, 10)
        cv2.line(image, (104, 75), (180, 75), 0, 10)
        cv2.line(image, (184, 75), (260, 75), 0, 10)
        params = WallDetectionParameters(
            structural_mode=True,
            minimum_line_length=40,
            maximum_line_gap=10,
        )
        result = detect_wall_lines(image, parameters=params)
        self.assertEqual(len(result.candidates), 1)
        self.assertGreaterEqual(result.candidates[0].length_pixels, 220.0)

    def test_resolution_scaling_adapts_thickness_and_coordinates(self):
        # Base resolution 200x200 vs 2x scaled 400x400
        img_base = binary_canvas(200, 200)
        cv2.line(img_base, (20, 100), (180, 100), 0, 8)
        img_scaled = cv2.resize(img_base, (400, 400), interpolation=cv2.INTER_NEAREST)

        res_base = detect_wall_lines(img_base, parameters=WallDetectionParameters(structural_mode=True, minimum_line_length=30))
        res_scaled = detect_wall_lines(img_scaled, parameters=WallDetectionParameters(structural_mode=True, minimum_line_length=60))

        self.assertEqual(len(res_base.candidates), 1)
        self.assertEqual(len(res_scaled.candidates), 1)
        self.assertAlmostEqual(res_base.candidates[0].estimated_thickness_pixels, 8.0, delta=2.0)
        self.assertAlmostEqual(res_scaled.candidates[0].estimated_thickness_pixels, 16.0, delta=3.0)


if __name__ == "__main__":
    unittest.main()
