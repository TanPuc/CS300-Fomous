# from dataclasses import asdict
# from datetime import datetime, timedelta

# import pytest

# from extraction import config
# from extraction.prompt import EVENT_FIELDS, RESPONSE_SCHEMA, build_user_text
# from extraction.validate import parse_output, validate


# def test_prompt_formats_source_fallback_and_numbered_links(post, monkeypatch):
#     monkeypatch.setattr(config, "MAX_BODY_CHARS", 3)
#     values = asdict(post) | {"published_at": None}
#     text = build_user_text(values, images_attached=True)
#     assert "Source site: fbb.hcmus.edu.vn" in text
#     assert f"Published: {post.published_raw}" in text
#     assert f"Website tags (hints only): {post.tags[0]}" in text
#     assert f"Body text:\n{post.body_text[:3]}\n\n" in text
#     assert f"Image URLs:\n1. {post.image_urls[0]}" in text
#     assert f"Outbound links:\n1. {post.outbound_links[0]}" in text
#     assert "attached images are posters" in text
#     assert "attached images" not in build_user_text(values, images_attached=False)
#     assert list(RESPONSE_SCHEMA["properties"])[0] == "reason"


# def test_parse_fenced_json(model_output, model_reply):
#     assert parse_output(f"  ```JSON\r\n{model_reply}\r\n```\n") == model_output


# def test_parse_rejects_non_json_constants():
#     with pytest.raises(ValueError, match="Invalid JSON constant"):
#         parse_output('{"is_event": NaN}')


# @pytest.mark.parametrize("bad", [[], None, {"reason": "missing keys"}])
# def test_invalid_structure(post, bad):
#     with pytest.raises(ValueError, match="schema key"):
#         validate(bad, asdict(post))


# @pytest.mark.parametrize("bad", [0, "true", None])
# def test_non_boolean_is_invalid(post, model_output, bad):
#     with pytest.raises(ValueError, match="boolean"):
#         validate(dict(model_output, is_event=bad), asdict(post))


# def test_non_event_clears_event_fields(post, model_output):
#     row = validate({**model_output, "is_event": False, "title": "Ignore"}, asdict(post))
#     assert row["is_event"] == 0
#     assert all(row[field] is None for field in (*EVENT_FIELDS, "tags"))
#     assert "reason" not in row
#     assert datetime.fromisoformat(row["created_at"]).utcoffset() == timedelta(hours=7)


# def test_string_cleanup_type_title_and_url_rules(post, model_output):
#     row = validate(dict(
#         model_output, event_type="unknown", title=" ", description=" Description.  ",
#         banner_url=f" {post.image_urls[0]} ", meeting_url="https://example.org/in-body",
#         registration_url="https://invented.example", location_name=42,
#     ), asdict(post))
#     assert row["event_type"] is None
#     assert row["tags"] == "[]"
#     assert row["title"] == post.title
#     assert row["description"] == "Description."
#     assert row["banner_url"] == post.image_urls[0]
#     assert row["meeting_url"] == "https://example.org/in-body"
#     assert row["registration_url"] is None
#     assert row["location_name"] is None


# @pytest.mark.parametrize(("values", "expected"), [
#     (("2026-12-10", "2026-12-10", "2026-12-09"),
#      ("2026-12-10T00:00:00+07:00", "2026-12-10T23:59:59+07:00", "2026-12-09T23:59:59+07:00")),
#     (("2026-12-10T10:00", "2026-12-10T04:00Z", "2026-12-10T04:00+01:00"),
#      ("2026-12-10T10:00:00+07:00", "2026-12-10T04:00:00+00:00", "2026-12-10T04:00:00+01:00")),
#     (("2026-12-10T10:00", "2026-12-10T03:00Z", "2026-12-10T10:01"),
#      ("2026-12-10T10:00:00+07:00", None, None)),
#     (("10/12/2026", "2026-02-30", "20261210"), (None, None, None)),
# ])
# def test_dates(post, model_output, values, expected):
#     fields = ("start_at", "end_at", "registration_deadline")
#     row = validate(model_output | dict(zip(fields, values)), asdict(post))
#     assert tuple(row[field] for field in fields) == expected


# def test_application_only_keeps_deadline(post, model_output):
#     row = validate(dict(model_output, event_type="application", start_at="2026-12-01",
#                         end_at="2026-12-02", registration_deadline="2026-12-10"), asdict(post))
#     assert row["start_at"] is row["end_at"] is None
#     assert row["registration_deadline"] == "2026-12-10T23:59:59+07:00"
#     assert row["tags"] == '["application"]'
