import json
import sqlite3
from collections import Counter, defaultdict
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


def _show_posts(
    connection: sqlite3.Connection, posts: list[sqlite3.Row], results: list[sqlite3.Row]
) -> None:
    if not posts:
        st.info("No parsed posts are available yet.")
        return

    hashes = {post["url"]: post["content_hash"] for post in posts}
    by_url = defaultdict(list)
    for row in results:
        by_url[row["post_url"]].append(row)

    titles = {post["url"]: post["title"] or "Untitled" for post in posts}
    counts = Counter(titles.values())

    def post_label(url: str) -> str:
        title = titles[url]
        if counts[title] > 1:
            title = f"{title} · {url}"
        for row in by_url[url]:
            if row["content_hash"] == hashes[url]:
                return f"{'Event' if row['is_event'] else 'Non-event'} · {title}"
        return f"Pending · {title}"

    url = st.selectbox("Post", options=list(titles), format_func=post_label)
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

    parsed, structured = st.columns(2, gap="large")
    with parsed:
        st.subheader("Parsed post")
        _show_parsed(post)
    with structured:
        st.subheader("Structured post")
        _show_structured(by_url[url], hashes[url])

    if results:
        with st.expander(f"All structured results ({len(results)})"):
            _show_results_table(results)


def _show_parsed(post: sqlite3.Row) -> None:
    st.caption("Title")
    st.text(post["title"] or "Untitled")
    if post["source_note"]:
        st.caption("Source note")
        st.text(post["source_note"])
    tags = _list_items(post["tags"])
    if tags:
        st.caption("Tags")
        st.text(", ".join(tags))

    st.caption("Post body")
    st.text(post["body_text"] or "No body text was stored.")

    images = _list_items(post["image_urls"])
    links = _list_items(post["outbound_links"])
    with st.expander(f"Images ({len(images)}) and outbound links ({len(links)})"):
        st.caption("Image URLs")
        st.text("\n".join(images) if images else "No image URLs were stored.")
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


def _show_results_table(results: list[sqlite3.Row]) -> None:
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


def _show_structured(results: list[sqlite3.Row], content_hash: str) -> None:
    if not results:
        st.info("This post has no extraction results yet.")
        return

    # Results arrive newest first. Prefer the latest extraction of the displayed body.
    row = next((item for item in results if item["content_hash"] == content_hash), results[0])
    if len(results) > 1:
        by_id = {item["id"]: item for item in results}
        selected = st.selectbox(
            "Extraction",
            options=list(by_id),
            index=list(by_id).index(row["id"]),
            format_func=lambda i: f"#{i} · {by_id[i]['prompt_version']} · {by_id[i]['created_at']}",
        )
        row = by_id[selected]
    else:
        st.caption(f"Prompt {row['prompt_version']} · Extracted {row['created_at']}")
    if row["content_hash"] != content_hash:
        st.warning("This extraction used an earlier version of the post.")
    if not row["is_event"]:
        st.info("Classified as a non-event.")
        return

    with st.container(border=True):
        st.caption("Classification")
        st.text("Event")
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

            sites = sorted({row["source_site"] for rows in (posts, skipped, errors) for row in rows})
            site = st.selectbox("Source site", ["All sites", *sites])
            if site != "All sites":
                posts = [row for row in posts if row["source_site"] == site]
                skipped = [row for row in skipped if row["source_site"] == site]
                errors = [row for row in errors if row["source_site"] == site]
                urls = {row["url"] for row in posts}
                results = [row for row in results if row["post_url"] in urls]

            posts_tab, diagnostics_tab = st.tabs(["Posts", "Diagnostics"])
            with posts_tab:
                _show_posts(connection, posts, results)
            with diagnostics_tab:
                _show_diagnostics(len(posts), skipped, errors)
    except sqlite3.Error as error:
        st.error("The staging database could not be read.")
        st.text(str(error))


if __name__ == "__main__":
    main()
