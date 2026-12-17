import json
import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path
from urllib.parse import urlsplit

import streamlit as st

from retrieval import config, db


def _list_items(value: str | None) -> list[str]:
    if not value:
        return []
    try:
        items = json.loads(value)
    except json.JSONDecodeError:
        return []
    return [item for item in items if isinstance(item, str)] if isinstance(items, list) else []


def _post_link(url: str, key: str) -> None:
    try:
        parsed = urlsplit(url)
    except ValueError:
        st.text(url)
        return
    if parsed.scheme in {"https", "http"} and parsed.hostname:
        st.link_button("Open original post", url, key=key)
    else:
        st.text(url)


def _show_posts(connection: sqlite3.Connection, posts: list[sqlite3.Row]) -> None:
    if not posts:
        st.info("No parsed posts are available yet.")
        return

    titles = {post["url"]: post["title"] or "Untitled" for post in posts}
    counts = Counter(titles.values())
    url = st.selectbox(
        "Post",
        options=list(titles),
        format_func=lambda url: f"{titles[url]} · {url}" if counts[titles[url]] > 1 else titles[url],
    )
    if url is None:
        return
    post = db.parsed_post(connection, url)
    if post is None:
        st.info("This post is no longer available. Refresh to update the list.")
        return

    with st.container(border=True):
        source, published, fetched, lastmod = st.columns(4)
        with source:
            st.caption("Source")
            st.text(post["source_site"])
        with published:
            st.caption("Published")
            st.text(post["published_at"] or post["published_raw"] or "Unknown")
        with fetched:
            st.caption("Fetched")
            st.text(post["fetched_at"])
        with lastmod:
            st.caption("Lastmod")
            st.text(post["sitemap_lastmod"] or "Unknown")
        _post_link(post["url"], "parsed_post_link")

    if post["source_note"]:
        st.caption("Source note")
        st.text(post["source_note"])
    tags = _list_items(post["tags"])
    if tags:
        st.caption("Tags")
        st.text(", ".join(tags))

    st.subheader("Post body")
    st.text(post["body_text"] or "No body text was stored.")

    images = _list_items(post["image_urls"])
    links = _list_items(post["outbound_links"])
    with st.expander(f"Images ({len(images)}) and outbound links ({len(links)})"):
        image_column, link_column = st.columns(2)
        with image_column:
            st.caption("Image URLs")
            st.text("\n".join(images) if images else "No image URLs were stored.")
        with link_column:
            st.caption("Outbound links")
            st.text("\n".join(links) if links else "No outbound links were stored.")


def _show_diagnostics(
    parsed_count: int, skipped: list[sqlite3.Row], errors: list[sqlite3.Row]
) -> None:
    parsed_metric, skipped_metric, error_metric = st.columns(3)
    parsed_metric.metric("Parsed posts", parsed_count, border=True)
    skipped_metric.metric("Skipped pages", len(skipped), border=True)
    error_metric.metric("Fetch errors", len(errors), border=True)

    st.subheader("Skipped pages")
    if skipped:
        st.dataframe(
            [dict(row) for row in skipped],
            hide_index=True,
            column_config={"url": "URL", "source_site": "Source", "fetched_at": "Fetched"},
        )
    else:
        st.info("No pages have been marked as skipped.")

    st.subheader("Fetch errors")
    if errors:
        st.dataframe(
            [dict(row) for row in errors],
            hide_index=True,
            column_config={
                "url": "URL",
                "source_site": "Source",
                "error": "Error",
                "attempted_at": "Attempted",
            },
        )
    else:
        st.info("No fetch errors have been recorded.")


def _show_structured(results: list[sqlite3.Row]) -> None:
    if not results:
        st.info("No structured results yet. They will appear here after extraction runs.")
        return

    by_id = {row["id"]: row for row in results}
    st.dataframe(
        [
            {
                "Result": row["id"],
                "Classification": "Event" if row["is_event"] else "Non-event",
                "Title": row["title"] or row["source_title"] or row["post_url"],
                "Start": row["start_at"],
                "Prompt version": row["prompt_version"],
                "Extracted": row["created_at"],
            }
            for row in results
        ],
        hide_index=True,
    )
    selected = st.selectbox("Result to inspect", options=list(by_id), format_func=lambda i: f"#{i}")
    if selected is None:
        return
    row = by_id[selected]
    with st.container(border=True):
        _post_link(row["post_url"], "structured_post_link")
        fields = (
            ("Title", "title"),
            ("Description", "description"),
            ("Banner URL", "banner_url"),
            ("Start", "start_at"),
            ("End", "end_at"),
            ("Registration deadline", "registration_deadline"),
            ("Location", "location_name"),
            ("Address", "location_address"),
            ("Meeting URL", "meeting_url"),
            ("Registration URL", "registration_url"),
        )
        for label, key in fields:
            st.caption(label)
            if row[key]:
                st.text(row[key])
            else:
                st.text("None")
        tags = _list_items(row["tags"])
        if tags:
            st.caption("Tags")
            st.text(", ".join(tags))


def main() -> None:
    st.set_page_config(page_title="Staging database", layout="wide")
    st.title("Staging database")
    path = Path(__file__).resolve().parent / config.DB_PATH
    if not path.is_file():
        st.info("No staging database found. Run retrieval first to populate it.")
        st.code("python -m retrieval.cli run --site fbb", language="shell")
        return

    try:
        with closing(db.open_read_only(path)) as connection:
            posts = db.parsed_posts(connection)
            skipped = db.skipped_posts(connection)
            errors = db.fetch_errors(connection)
            results = db.structured_posts(connection)

            posts_tab, diagnostics_tab, structured_tab = st.tabs(
                ["Parsed posts", "Diagnostics", "Structured results"]
            )
            with posts_tab:
                _show_posts(connection, posts)
            with diagnostics_tab:
                _show_diagnostics(len(posts), skipped, errors)
            with structured_tab:
                _show_structured(results)
    except sqlite3.Error as error:
        st.error("The staging database could not be read.")
        st.text(str(error))


if __name__ == "__main__":
    main()
