import json
from pathlib import Path
from unittest.mock import Mock

import pytest
import requests

from extraction import config, llm
from extraction.prompt import RESPONSE_SCHEMA


def response(status, payload=None):
    return Mock(status_code=status, json=Mock(return_value=payload))


@pytest.fixture(autouse=True)
def provider_settings(monkeypatch):
    monkeypatch.setattr(config, "LLM_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")


def test_gemini_payload_and_response(monkeypatch):
    fixture = Path(__file__).resolve().parents[1] / "fixtures" / "gemini-response.json"
    post = Mock(return_value=response(200, json.loads(fixture.read_text())))
    monkeypatch.setattr(llm.requests, "post", post)
    assert llm.complete("system", "user", [("image/jpeg", b"image")]) == "{}"
    args, options = post.call_args
    assert args == (f"{config.GEMINI_BASE_URL}/models/{config.GEMINI_MODEL}:generateContent",)
    assert options["headers"] == {"x-goog-api-key": "test-key"}
    assert options["timeout"] == config.GEMINI_TIMEOUT_SECONDS
    assert options["allow_redirects"] is False
    payload = options["json"]
    assert payload["system_instruction"] == {"parts": [{"text": "system"}]}
    assert payload["contents"][0]["parts"] == [
        {"text": "user"}, {"inline_data": {"mime_type": "image/jpeg", "data": "aW1hZ2U="}},
    ]
    generation = payload["generationConfig"]
    assert generation["responseMimeType"] == "application/json"
    assert generation["responseJsonSchema"]["propertyOrdering"][0] == "reason"


@pytest.mark.parametrize("device", ["cpu", "gpu"])
def test_ollama_payload(monkeypatch, device):
    monkeypatch.setattr(config, "LLM_PROVIDER", "local")
    monkeypatch.setattr(config, "LOCAL_DEVICE", device)
    post = Mock(return_value=response(200, {"message": {"content": "{}"}}))
    monkeypatch.setattr(llm.requests, "post", post)
    assert llm.complete("system", "user", [("image/jpeg", b"image")]) == "{}"
    args, settings = post.call_args
    request = settings["json"]
    assert args == (config.LOCAL_BASE_URL + "/api/chat",)
    assert settings["headers"] == {}
    assert settings["timeout"] == config.LOCAL_TIMEOUT_SECONDS
    assert request["model"] == (config.LOCAL_MODEL_CPU if device == "cpu" else config.LOCAL_MODEL_GPU)
    assert request["options"]["num_ctx"] == config.LOCAL_NUM_CTX
    assert request["options"].get("num_gpu") == (0 if device == "cpu" else None)
    assert request["format"] == RESPONSE_SCHEMA
    assert request["stream"] is False
    assert request["messages"] == [
        {"role": "system", "content": "system"},
        {"role": "user", "content": "user", "images": ["aW1hZ2U="]},
    ]


def test_transient_failures_retry_until_success(monkeypatch):
    result = {"candidates": [{"content": {"parts": [{"text": "{}"}]}}]}
    request = Mock(side_effect=[requests.Timeout(), response(503), response(429), response(200, result)])
    delay = Mock()
    monkeypatch.setattr(llm.requests, "post", request)
    monkeypatch.setattr(llm.time, "sleep", delay)
    monkeypatch.setattr(config, "MAX_RETRIES", 3)
    assert llm.complete("system", "user", []) == "{}"
    assert [call.args[0] for call in delay.call_args_list] == [
        config.RETRY_BACKOFF_SECONDS * attempt for attempt in (1, 2, 3)
    ]


@pytest.mark.parametrize(("result", "error", "message", "attempts"), [
    (response(429), llm.QuotaExceeded, "HTTP 429", 3),
    (response(503), llm.LLMError, "HTTP 503", 3),
    (requests.Timeout(), llm.LLMError, "timed out", 3),
    (requests.ConnectionError("test-key"), llm.ProviderUnavailable, "Cannot connect", 1),
    (response(200, {"candidates": []}), llm.LLMError, "no candidate", 1),
    (response(401), llm.LLMError, "HTTP 401", 1),
])
def test_provider_failures(monkeypatch, result, error, message, attempts):
    request = Mock(side_effect=[result] * attempts)
    monkeypatch.setattr(llm.requests, "post", request)
    monkeypatch.setattr(llm.time, "sleep", Mock())
    monkeypatch.setattr(config, "MAX_RETRIES", 2)
    with pytest.raises(error, match=message) as failure:
        llm.complete("system", "user", [])
    assert "test-key" not in str(failure.value)
    assert request.call_count == attempts


def test_missing_key_aborts_without_request(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY")
    request = Mock()
    monkeypatch.setattr(llm.requests, "post", request)
    with pytest.raises(llm.ProviderUnavailable, match="Missing Gemini API key"):
        llm.complete("system", "user", [])
    request.assert_not_called()
