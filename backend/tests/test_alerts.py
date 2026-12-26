from unittest.mock import MagicMock, patch

import pytest
from google.genai import errors
from pydantic import BaseModel

from app import alerts, config, gemini_client


@pytest.fixture(autouse=True)
def mail_settings(monkeypatch):
    monkeypatch.setattr(config, "ALERT_EMAIL_TO", "dev@example.com")
    monkeypatch.setattr(config, "SMTP_USER", "bot@example.com")
    monkeypatch.setattr(config, "SMTP_PASSWORD", "app-password")
    monkeypatch.setattr(config, "GEMINI_API_KEY", "SECRET-GEMINI-KEY")
    monkeypatch.setattr(config, "ALERT_COOLDOWN_MINUTES", 60)
    alerts._last_sent.clear()
    # Run the "background" send inline so the test can see it.
    monkeypatch.setattr(alerts.threading, "Thread",
                        lambda target, args, daemon: MagicMock(start=lambda: target(*args)))


class _Answer(BaseModel):
    text: str


def test_classify():
    assert alerts.classify(429) == alerts.QUOTA
    assert alerts.classify(402) == alerts.QUOTA
    assert alerts.classify(401) == alerts.INVALID_KEY
    assert alerts.classify(400, "API key not valid. Please pass a valid API key.") == alerts.INVALID_KEY
    assert alerts.classify(400, "Invalid JSON payload") is None
    assert alerts.classify(500) is None


def test_first_failure_emails_immediately_and_hides_the_key():
    with patch.object(alerts.smtplib, "SMTP_SSL") as smtp:
        assert alerts.report_key_problem("Gemini", alerts.QUOTA, "quota for SECRET-GEMINI-KEY exceeded")
    sent = smtp.return_value.__enter__.return_value.send_message.call_args.args[0]
    assert sent["To"] == "dev@example.com"
    assert "Gemini" in sent["Subject"]
    body = sent.get_content()
    assert "SECRET-GEMINI-KEY" not in body and "[hidden]" in body
    assert "GEMINI_API_KEY" in body


def test_repeat_failures_within_cooldown_send_one_email(monkeypatch):
    with patch.object(alerts.smtplib, "SMTP_SSL") as smtp:
        for _ in range(50):
            alerts.report_key_problem("Gemini", alerts.QUOTA, "429")
    assert smtp.return_value.__enter__.return_value.send_message.call_count == 1


def test_cooldown_zero_emails_every_failure(monkeypatch):
    monkeypatch.setattr(config, "ALERT_COOLDOWN_MINUTES", 0)
    with patch.object(alerts.smtplib, "SMTP_SSL") as smtp:
        for _ in range(3):
            alerts.report_key_problem("Gemini", alerts.QUOTA, "429")
    assert smtp.return_value.__enter__.return_value.send_message.call_count == 3


def test_no_email_when_mail_not_configured(monkeypatch):
    monkeypatch.setattr(config, "SMTP_PASSWORD", "")
    with patch.object(alerts.smtplib, "SMTP_SSL") as smtp:
        assert not alerts.report_key_problem("Gemini", alerts.QUOTA, "429")
    smtp.assert_not_called()


def test_gemini_429_raises_friendly_error_and_alerts(monkeypatch):
    exc = errors.ClientError(429, {"error": {"code": 429, "message": "Resource exhausted", "status": "RESOURCE_EXHAUSTED"}})
    monkeypatch.setattr(gemini_client._client.models, "generate_content", MagicMock(side_effect=exc))
    with patch.object(gemini_client, "report_key_problem") as report:
        with pytest.raises(gemini_client.GeminiUnavailableError, match="developer has been notified"):
            gemini_client.generate_structured(contents="x", system_instruction="y", schema=_Answer)
    report.assert_called_once()
    assert report.call_args.args[:2] == ("Gemini", alerts.QUOTA)
    gemini_client._client.models.generate_content.assert_called_once()  # no pointless retries
