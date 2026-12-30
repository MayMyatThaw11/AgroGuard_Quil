from types import SimpleNamespace
from unittest.mock import patch

import httpx
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.db.models.alert import Alert
from app.db.models.notification_delivery import Notification
from app.services.alerting import create_alert_for_assessment
from app.services.telegram import format_alert_message, send_telegram_message


def test_alert_message_contains_measured_sensor_value() -> None:
    message = format_alert_message(
        field_name="Demo field",
        risk_type="soil_moisture_below_range",
        recommendation="Irrigate now.",
        health_score=25,
        evidence={
            "factors": [
                {
                    "factor": "soil_moisture",
                    "value": 10,
                    "unit": "%",
                    "range_min": 40,
                    "range_max": 80,
                }
            ]
        },
    )

    assert "Growing-condition estimate: 25.0%" in message
    assert "Measured soil_moisture: 10 %" in message
    assert "safe range 40-80 %" in message


def test_invalid_telegram_response_is_reported() -> None:
    response = httpx.Response(
        404,
        request=httpx.Request("POST", "https://api.telegram.org/botinvalid/sendMessage"),
    )
    with patch("app.services.telegram.get_settings") as get_settings:
        from pydantic import SecretStr

        get_settings.return_value.telegram_bot_token = SecretStr("invalid")
        get_settings.return_value.telegram_chat_id = "123"
        with patch("app.services.telegram.httpx.Client") as client_factory:
            client_factory.return_value.__enter__.return_value.post.side_effect = (
                httpx.HTTPStatusError("not found", request=response.request, response=response)
            )
            result = send_telegram_message("test")

    assert result.status == "failed"
    assert result.error_code == "telegram_http_404"



class _Session:
    def __init__(self, session: Session) -> None:
        self._session = session
        self.add = session.add

    def __getattr__(self, name: str):
        async def call(*args, **kwargs):
            return getattr(self._session, name)(*args, **kwargs)

        return call


@pytest.mark.asyncio
async def test_third_failed_alert_within_hour_does_not_raise_multiple_results() -> None:
    engine = create_engine("sqlite://")
    Alert.__table__.create(engine)
    Notification.__table__.create(engine)
    field = SimpleNamespace(id=1, name="Demo field")
    failed = SimpleNamespace(status="failed", error_code="telegram_disabled")
    with (
        patch("app.services.alerting.send_telegram_message", return_value=failed),
        Session(engine, expire_on_commit=False) as session,
    ):
        for i in range(1, 4):
            assessment = SimpleNamespace(
                id=i,
                status="critical",
                primary_risk="soil_moisture_below_range",
                recommendation="Irrigate now.",
                health_score=20.0,
                evidence={},
            )
            alert, delivery = await create_alert_for_assessment(
                _Session(session), field=field, assessment=assessment
            )
            assert alert is not None
            assert delivery is not None and delivery.status == "failed"
    engine.dispose()
