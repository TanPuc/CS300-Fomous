from contextlib import closing

import pytest

from retrieval import db
from retrieval.models import Post


@pytest.fixture
def connection(tmp_path):
    with closing(db.init_db(str(tmp_path / "staging.db"))) as conn:
        yield conn


@pytest.fixture
def post():
    return Post(
        url="https://fbb.hcmus.edu.vn/seminar", source_site="fbb",
        title="Hội thảo sinh học", published_raw="07/12/2026",
        published_at="2026-12-07T08:30:00+07:00",
        body_text="Mời sinh viên đăng ký tham dự hội thảo tại https://example.org/in-body",
        body_html="<p>Hội thảo</p>",
        image_urls=["https://fbb.hcmus.edu.vn/poster.png"],
        outbound_links=["https://example.org/register"],
        source_note="FBB", tags=["Sinh học"], sitemap_lastmod="2026-12-07",
        content_hash="hash", fetched_at="2026-12-08T08:30:00+07:00",
    )
import json

import pytest

from extraction.prompt import RESPONSE_SCHEMA


@pytest.fixture
def model_output():
    return dict.fromkeys(RESPONSE_SCHEMA["properties"]) | {
        "reason": "It announces a seminar.", "is_event": True, "event_type": "seminar",
    }


@pytest.fixture
def model_reply(model_output):
    return json.dumps(model_output)
