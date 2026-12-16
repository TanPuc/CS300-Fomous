import logging

import os
import time
from base64 import b64encode

import requests

from . import config
from .prompt import RESPONSE_SCHEMA

from pathlib import Path
from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[2] / ".env.local")

logger = logging.getLogger(__name__)

class LLMError(RuntimeError):
    pass


class QuotaExceeded(LLMError):
    pass


class ProviderUnavailable(LLMError):
    pass


def model_name() -> str:
    if config.LLM_PROVIDER == "gemini":
        return config.GEMINI_MODEL
    if config.LLM_PROVIDER == "local":
        if config.LOCAL_DEVICE == "cpu":
            return config.LOCAL_MODEL_CPU
        if config.LOCAL_DEVICE == "gpu":
            return config.LOCAL_MODEL_GPU
        raise ProviderUnavailable("LOCAL_DEVICE must be 'gpu' or 'cpu'")
    raise ProviderUnavailable("LLM_PROVIDER must be 'gemini' or 'local'")


def _gemini_key() -> str:
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        raise ProviderUnavailable(f"Missing Gemini API key.")
    return key


def _request(url: str, payload: dict, headers: dict, timeout: float) -> dict:
    provider = config.LLM_PROVIDER
    for attempt in range(config.MAX_RETRIES + 1):
        try:
            response = requests.post(
                url, json=payload, headers=headers, timeout=timeout, allow_redirects=False,
            )
        except requests.Timeout:
            logger.info(f"{provider} request timed out. Attempt: {attempt+1}.")
            if attempt == config.MAX_RETRIES:
                raise LLMError(f"{provider} request timed out") from None
        except requests.ConnectionError:
            raise ProviderUnavailable(f"Cannot connect to {provider} at {url}") from None
        except requests.RequestException:
            raise LLMError(f"{provider} request failed") from None
        else:
            status = response.status_code
            if 200 <= status < 300:
                try:
                    return response.json()
                except ValueError:
                    raise LLMError(f"{provider} returned an invalid API response") from None
            transient = status == 429 or 500 <= status < 600
            if not transient or attempt == config.MAX_RETRIES:
                if status == 429:
                    raise QuotaExceeded(f"{provider} quota exhausted (HTTP 429)")
                raise LLMError(f"{provider} returned HTTP {status}")
        time.sleep(config.RETRY_BACKOFF_SECONDS * (attempt + 1))


def complete(system_prompt: str, user_text: str, images: list[tuple[str, bytes]]) -> str:
    model = model_name()
    if config.LLM_PROVIDER == "gemini":
        url = f"{config.GEMINI_BASE_URL.rstrip('/')}/models/{model}:generateContent"
        parts = [{"text": user_text}]
        parts.extend(
            {"inline_data": {"mime_type": mime, "data": b64encode(data).decode("ascii")}}
            for mime, data in images
        )
        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {
                "temperature": config.TEMPERATURE,
                "responseMimeType": "application/json",
                "responseJsonSchema": {**RESPONSE_SCHEMA, "propertyOrdering": RESPONSE_SCHEMA["required"]},
            },
        }
        response = _request(url, payload, {"x-goog-api-key": _gemini_key()},
                            config.GEMINI_TIMEOUT_SECONDS)
        try:
            parts = response["candidates"][0]["content"]["parts"]
            reply = "".join(part.get("text", "") for part in parts if not part.get("thought"))
        except (AttributeError, KeyError, IndexError, TypeError):
            raise LLMError("Gemini returned no candidate text") from None
    else:
        url = f"{config.LOCAL_BASE_URL.rstrip('/')}/api/chat"
        user = {"role": "user", "content": user_text}
        if images:
            user["images"] = [b64encode(data).decode("ascii") for _, data in images]
        options = {"temperature": config.TEMPERATURE, "num_ctx": config.LOCAL_NUM_CTX}
        if config.LOCAL_DEVICE == "cpu":
            options["num_gpu"] = 0
        payload = {
            "model": model, "stream": False, "messages": [
                {"role": "system", "content": system_prompt}, user,
            ],
            "format": RESPONSE_SCHEMA, "options": options,
        }
        response = _request(url, payload, {}, config.LOCAL_TIMEOUT_SECONDS)
        try:
            reply = response["message"]["content"]
        except (KeyError, TypeError):
            raise LLMError("Ollama returned no message text") from None

    if not isinstance(reply, str) or not reply.strip():
        raise LLMError(f"{config.LLM_PROVIDER} returned no text")
    return reply
