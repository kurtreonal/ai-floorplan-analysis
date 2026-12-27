"""Panel audit A-04: fixable workspace errors say what to fix, not "please try again"."""
import re
from pathlib import Path

import pytest

from app.api.routes.plan_interpretation import GENERIC_MESSAGE, MESSAGES, _error
from app.services.interpretation_records import PlanInterpretationError

SERVICES = Path(__file__).resolve().parents[1] / 'app/services'
# The workspace service re-raises analysis-settings errors under the same code.
SOURCES = ('interpretation_records.py', 'interpretation_review_service.py', 'approved_layout_service.py',
           'analysis_settings_service.py')


def _detail(code):
    return _error(PlanInterpretationError(code)).detail['error']


def _raised_codes():
    source = ''.join((SERVICES / name).read_text(encoding='utf-8') for name in SOURCES)
    codes = set(re.findall(r"""(?:_fail|AnalysisSettingsError)\(\s*['"]([A-Z_]+)['"]\s*\)""", source))
    codes |= {f'DUPLICATE_{label}_IDENTITY' for label in ('WALL', 'ROOM', 'SYMBOL')}  # _unique_ids
    return codes


def test_every_public_code_the_service_raises_has_its_own_message():
    public = {code for code in _raised_codes() if _detail(code)['code'] == code}
    assert {'OBSERVED_WIRING_ELEVATION_REQUIRED', 'CHECKLIST_PENDING', 'METRIC_INPUTS_UNRESOLVED',
            'SYMBOL_MAPPING_REQUIRED', 'OBSERVED_WIRING_INCOMPLETE'} <= public
    generic = sorted(code for code in public if _detail(code)['message'] == GENERIC_MESSAGE)
    assert generic == []


@pytest.mark.parametrize('code', sorted(MESSAGES))
def test_message_is_returned_for_its_code(code):
    assert _detail(code)['message'] == MESSAGES[code]


def test_unknown_internal_errors_stay_generic():
    detail = _detail('SOMETHING_INTERNAL')
    assert detail == {'code': 'DEMO_INTERPRETATION_FAILED', 'message': GENERIC_MESSAGE, 'details': {}}
