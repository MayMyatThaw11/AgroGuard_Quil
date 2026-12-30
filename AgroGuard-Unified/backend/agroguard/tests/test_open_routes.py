import pytest
from fastapi.testclient import TestClient

from app.api.v1.endpoints import council, demo
from app.core.config import get_settings
from app.db.session import get_db_session
from app.main import app


@pytest.fixture
def client():
    app.dependency_overrides[get_db_session] = lambda: None
    yield TestClient(app)
    app.dependency_overrides.pop(get_db_session)


@pytest.mark.parametrize("path", ["demo/reset", "demo-scenarios/healthy/reset"])
@pytest.mark.parametrize(("environment", "status"), [("production", 404), ("development", 200)])
def test_demo_reset_is_off_in_production(client, monkeypatch, path, environment, status):
    calls = []

    async def reset(data, session):
        calls.append(data.scenario)
        return {}

    monkeypatch.setattr(demo, "_reset_demo", reset)
    monkeypatch.setattr(get_settings(), "environment", environment)
    response = client.post(f"/api/v1/{path}", json={"scenario": "healthy"})
    assert response.status_code == status
    assert calls == ([] if status == 404 else ["healthy"])


@pytest.mark.parametrize("provider", ["custom", "openai", "ollama"])
@pytest.mark.parametrize(
    "endpoint",
    [
        "http://127.0.0.1:5432",
        "http://169.254.169.254/latest/meta-data",
        "https://api.openai.com.evil.example/v1",
        "https://api.openai.com/v1@127.0.0.1",
    ],
)
def test_council_refuses_unknown_endpoints(client, monkeypatch, provider, endpoint):
    calls = []

    async def ping(config):
        calls.append(config.endpoint)
        return {"ok": True}

    async def stream(messages, config):
        calls.append(config.endpoint)
        yield "text"

    monkeypatch.setattr(council, "ping_provider", ping)
    monkeypatch.setattr(council, "stream_provider_chat", stream)
    target = {"provider": provider, "endpoint": endpoint}
    pinged = client.post("/api/v1/council/ping", json=target)
    chatted = client.post(
        "/api/v1/council/chat",
        json={"agent_id": "alpha", "message": "hi", "provider_config": target},
    )
    assert (pinged.status_code, chatted.status_code, calls) == (422, 422, [])


@pytest.mark.parametrize("endpoint", ["", "https://api.openai.com/v1/"])
def test_council_still_reaches_known_providers(client, monkeypatch, endpoint):
    calls = []

    async def ping(config):
        calls.append(config.endpoint.rstrip("/"))
        return {"ok": True}

    monkeypatch.setattr(council, "ping_provider", ping)
    response = client.post(
        "/api/v1/council/ping", json={"provider": "openai", "endpoint": endpoint}
    )
    assert response.status_code == 200
    assert calls == ["https://api.openai.com/v1"]
