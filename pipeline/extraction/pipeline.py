import json
import logging
import sqlite3
import time

from retrieval import db
from retrieval.http import Fetcher

from . import config, llm
from .images import prepare_images
from .prompt import SYSTEM_PROMPT, build_user_text
from .validate import parse_output, validate


logger = logging.getLogger(__name__)


def _extract(post: dict, images: list[tuple[str, bytes]]) -> tuple[dict, dict]:
    user_text = build_user_text(post, images_attached=bool(images))
    for attempt in range(config.MAX_FORMAT_RETRIES + 1):
        reply = llm.complete(SYSTEM_PROMPT, user_text, images)
        try:
            output = parse_output(reply)
            return output, validate(output, post)
        except ValueError:
            if attempt == config.MAX_FORMAT_RETRIES:
                raise ValueError("Model reply failed JSON or schema validation") from None
            logger.warning("Retrying invalid model output for %s", post["url"])
            user_text += "\n\nReturn only a JSON object with every required schema key and a boolean is_event."
    raise RuntimeError("Format retry loop ended unexpectedly")


def run(connection: sqlite3.Connection, limit: int, dry_run: bool = False) -> int:
    started = time.monotonic()
    posts = db.select_unprocessed_posts(connection, config.PROMPT_VERSION, limit)
    model = "unavailable"
    images_used = events = non_events = skipped_no_content = 0
    errors = []
    fetchers = {}
    last_completion = None
    aborted = False
    delay = config.GEMINI_DELAY_SECONDS if config.LLM_PROVIDER == "gemini" else config.LOCAL_DELAY_SECONDS

    try:
        model = llm.model_name()
        for index, post in enumerate(posts, start=1):
            url = post["url"]
            logger.info("Processing %d/%d %s", index, len(posts), url)
            try:
                images = []
                text_length = len(post["body_text"] or "")
                if config.USE_IMAGES and post["image_urls"] and text_length < config.IMAGE_TEXT_THRESHOLD:
                    site = post["source_site"]
                    if site not in fetchers:
                        fetchers[site] = Fetcher(site)
                    images = prepare_images(post, fetchers[site])

                if config.USE_IMAGES and text_length < config.MIN_TEXT_CHARS and post["image_urls"] and not images:
                    skipped_no_content += 1
                    logger.info("Skipping %s because no poster could be prepared", url)
                    continue

                if last_completion is not None:
                    remaining = delay - (time.monotonic() - last_completion)
                    if remaining > 0:
                        time.sleep(remaining)
                images_used += len(images)
                try:
                    output, row = _extract(post, images)
                finally:
                    last_completion = time.monotonic()
                logger.info("%s: %s", url, output["reason"])

                if dry_run:
                    print(json.dumps({"url": url, "reason": output["reason"], "row": row}, ensure_ascii=False))
                else:
                    db.insert_structured_post(connection, row)
                events += row["is_event"]
                non_events += 1 - row["is_event"]
            except (llm.QuotaExceeded, llm.ProviderUnavailable):
                errors.append(url)
                raise
            except Exception as error:
                errors.append(url)
                logger.error("Failed at %s: %s", url, error)
    except (llm.QuotaExceeded, llm.ProviderUnavailable) as error:
        logger.error("Extraction aborted: %s", error)
        aborted = True

    print(
        f"provider={config.LLM_PROVIDER} model={model} selected={len(posts)} "
        f"images_used={images_used} events={events} non_events={non_events} "
        f"skipped_no_content={skipped_no_content} errors={len(errors)} "
        f"seconds={time.monotonic() - started:.1f}"
    )
    for url in errors:
        print(f"error_url={url}")
    return int(aborted)
