import json
import re
from datetime import date, datetime, time
from zoneinfo import ZoneInfo

from . import config
from .prompt import EVENT_FIELDS, EVENT_TYPES, RESPONSE_SCHEMA


def _reject_constant(value: str) -> None:
    raise ValueError(f"Invalid JSON constant: {value}")


def parse_output(text: str) -> dict:
    text = text.strip()
    fenced = re.fullmatch(r"```(?:json)?[ \t]*\r?\n(.*?)\r?\n```", text, re.IGNORECASE | re.DOTALL)
    return json.loads(fenced[1] if fenced else text, parse_constant=_reject_constant)


def _strip(value) -> str | None:
    return (value.strip() or None) if isinstance(value, str) else None


def _parse_date(value: str | None, zone: ZoneInfo, day_time: time) -> datetime | None:
    if value is None:
        return None
    try:
        if re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
            return datetime.combine(date.fromisoformat(value), day_time, zone)
        if not re.match(r"[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}", value):
            return None
        if value.endswith("Z"):
            value = value[:-1] + "+00:00"
        parsed = datetime.fromisoformat(value)
    except ValueError:
        return None
    return parsed if parsed.tzinfo is not None else parsed.replace(tzinfo=zone)


def validate(model_output: dict, post: dict) -> dict:
    if (not isinstance(model_output, dict)
            or not RESPONSE_SCHEMA["properties"].keys() <= model_output.keys()
            or type(model_output["is_event"]) is not bool):
        raise ValueError("Expected a JSON object with every schema key and a boolean is_event")

    zone = ZoneInfo(config.TIMEZONE)
    row = dict.fromkeys((*EVENT_FIELDS, "tags"))
    row.update(
        post_url=post["url"], content_hash=post["content_hash"],
        prompt_version=config.PROMPT_VERSION, is_event=int(model_output["is_event"]),
        created_at=datetime.now(zone).isoformat(),
    )
    if not row["is_event"]:
        return row

    row.update({field: _strip(model_output[field]) for field in EVENT_FIELDS})

    if row["event_type"] not in EVENT_TYPES:
        row["event_type"] = None
    row["tags"] = json.dumps([row["event_type"]] if row["event_type"] else [])
    row["title"] = row["title"] or _strip(post["title"])

    if row["banner_url"] not in post["image_urls"]:
        row["banner_url"] = None
    for field in ("meeting_url", "registration_url"):
        url = row[field]
        if url and url not in post["outbound_links"] and url not in (post["body_text"] or ""):
            row[field] = None

    start = _parse_date(row["start_at"], zone, time.min)
    end = _parse_date(row["end_at"], zone, time(23, 59, 59))
    deadline = _parse_date(row["registration_deadline"], zone, time(23, 59, 59))
    # Prompt rule changed 
    # if row["event_type"] == "application":
    #     start = end = None
    if start and end and end <= start:
        end = None
    # Deadline is of course after start 
    # if start and deadline and deadline > start:
    #     deadline = None
    row.update(
        start_at=start.isoformat() if start else None,
        end_at=end.isoformat() if end else None,
        registration_deadline=deadline.isoformat() if deadline else None,
    )
    return row
