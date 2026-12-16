"""Panel item S6: a requested start date can be today or later."""
from datetime import date, timedelta

import pytest
from pydantic import ValidationError

from app.schemas.project import ProjectCreate, ProjectDetailsValidation, StartDate
from app.services.client_intake_service import ClientProjectRequest

BASE = dict(name='Shop', location='Ortigas', contact_number='0917 555 0101', blueprint_availability='later', allocated_budget='1000',
            service_category='renovation', service_scopes=['electrical'])
REQUEST = BASE | {'request_id': '12345678-1234-1234-1234-123456789012'}
YESTERDAY, TODAY = str(date.today() - timedelta(days=1)), str(date.today())


@pytest.mark.parametrize('model,body', [(ProjectCreate, BASE), (ClientProjectRequest, REQUEST)])
def test_new_projects_reject_yesterday_and_accept_today(model, body):
    with pytest.raises(ValidationError, match='today or a later start date'):
        model.model_validate(body | {'preferred_start_date': YESTERDAY})
    assert str(model.model_validate(body | {'preferred_start_date': TODAY}).preferred_start_date) == TODAY


def test_stored_older_dates_still_load_but_a_changed_date_is_checked():
    assert ProjectDetailsValidation.model_validate(BASE | {'preferred_start_date': '2020-01-01'})
    with pytest.raises(ValidationError):
        StartDate.model_validate({'preferred_start_date': YESTERDAY})
    assert StartDate.model_validate({'preferred_start_date': TODAY})
