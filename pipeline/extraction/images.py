import logging
from contextlib import suppress
from hashlib import sha1
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.parse import unquote, urlsplit

import requests
from PIL import Image, ImageOps

from retrieval.http import Fetcher

from . import config


logger = logging.getLogger(__name__)


def prepare_images(post: dict, fetcher: Fetcher) -> list[tuple[str, bytes]]:
    if (not config.USE_IMAGES or not post["image_urls"]
            or len(post["body_text"] or "") >= config.IMAGE_TEXT_THRESHOLD):
        return []

    host = urlsplit(post["url"]).hostname
    directory = Path(config.IMAGE_DIR) / post["source_site"]
    images = []
    for url in post["image_urls"]:
        if len(images) >= config.MAX_IMAGES_PER_POST:
            break
        try:
            parsed = urlsplit(url)
            if (parsed.scheme not in {"http", "https"} or parsed.hostname != host
                    or parsed.username is not None or "\\" in url
                    or Path(unquote(parsed.path)).suffix.lower() in {".svg", ".gif", ".ico"}):
                continue
            path = directory / sha1(url.encode("utf-8")).hexdigest()
            try:
                with path.open("rb") as cached:
                    raw = cached.read(config.MAX_IMAGE_DOWNLOAD_BYTES + 1)
                was_cached = True
            except FileNotFoundError:
                raw = fetcher.fetch_bytes(url, config.MAX_IMAGE_DOWNLOAD_BYTES)
                was_cached = False

            if len(raw) > config.MAX_IMAGE_DOWNLOAD_BYTES:
                raise ValueError("Image exceeds download size limit")
            with Image.open(BytesIO(raw)) as original:
                if min(original.size) < config.MIN_IMAGE_SIDE:
                    raise ValueError("Image is smaller than the minimum side length")
                image = ImageOps.exif_transpose(original).convert("RGB")
                image.thumbnail((config.MAX_IMAGE_SIDE, config.MAX_IMAGE_SIDE), Image.Resampling.LANCZOS)
                output = BytesIO()
                image.save(output, "JPEG", quality=85)
            if not was_cached:
                temporary_path = None
                try:
                    directory.mkdir(parents=True, exist_ok=True)
                    with NamedTemporaryFile(dir=directory, delete=False) as temporary:
                        temporary_path = Path(temporary.name)
                        temporary.write(raw)
                    temporary_path.replace(path)
                except OSError as error:
                    logger.warning("Could not cache image %s: %s", url, error)
                    if temporary_path is not None:
                        with suppress(OSError):
                            temporary_path.unlink(missing_ok=True)
            images.append(("image/jpeg", output.getvalue()))
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError,
                requests.RequestException) as error:
            logger.warning("Skipping image %s: %s", url, error)
    return images
