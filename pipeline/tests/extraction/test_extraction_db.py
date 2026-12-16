from contextlib import closing
from dataclasses import replace

from retrieval import db
from retrieval.models import PostRef


def test_selection_orders_eligible_posts_and_decodes_lists(connection, post):
    older = replace(post, url=post.url + "/older", published_at="2026-12-06T00:00:00+07:00")
    undated = replace(post, url=post.url + "/unknown", published_at=None)
    for item in (undated, older, post):
        db.upsert_post(connection, item)
    db.upsert_not_post(connection, "fbb", PostRef(post.url + "/listing"), post.fetched_at)
    selected = db.select_unprocessed_posts(connection, "v1", 2)
    assert [item["url"] for item in selected] == [post.url, older.url]
    for name in ("image_urls", "outbound_links", "tags"):
        assert selected[0][name] == getattr(post, name)
    assert db.select_unprocessed_posts(connection, "v1", 3)[-1]["url"] == undated.url


def test_insert_is_idempotent_and_selection_tracks_versions_and_edits(tmp_path, post):
    path = str(tmp_path / "staging.db")
    row = dict.fromkeys((
        "title", "description", "banner_url", "start_at", "end_at", "registration_deadline",
        "location_name", "location_address", "meeting_url", "registration_url", "tags",
    ))
    row.update(post_url=post.url, content_hash=post.content_hash, prompt_version="v1",
               is_event=0, created_at="2026-12-08T09:00:00+07:00")
    with closing(db.init_db(path)) as connection:
        db.upsert_post(connection, post)
        db.insert_structured_post(connection, row)
        db.insert_structured_post(connection, dict(row, is_event=1))
    with closing(db.init_db(path)) as connection:
        assert db.select_unprocessed_posts(connection, "v1", 20) == []
        assert len(db.select_unprocessed_posts(connection, "v2", 20)) == 1
        db.upsert_post(connection, replace(post, content_hash="edit"))
        assert db.select_unprocessed_posts(connection, "v1", 20)[0]["content_hash"] == "edit"
        db.insert_structured_post(connection, dict(row, content_hash="edit"))
        db.insert_structured_post(connection, dict(row, content_hash="edit", prompt_version="v2"))
        assert sorted(result["is_event"] for result in db.structured_posts(connection)) == [0, 0, 0]
