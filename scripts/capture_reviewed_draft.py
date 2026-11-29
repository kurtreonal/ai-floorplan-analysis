"""Capture an existing saved annotation revision; does not train or reanalyse."""
import argparse
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))

from app.core.database import get_session_factory
from app.services.review_annotation_capture import capture_review_annotations


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--floor-plan-id', type=int, required=True)
    parser.add_argument('--review-id', type=int, help='Omit to capture the latest saved revision.')
    args = parser.parse_args()
    with get_session_factory()() as session:
        path, manifest = capture_review_annotations(session,
            floor_plan_id=args.floor_plan_id, review_id=args.review_id)
    print(json.dumps(dict(path=str(path), review_id=manifest['review_id'],
        review_revision=manifest['review_revision'], counts=manifest['counts'],
        training_ready=manifest['training_ready']), indent=2))
