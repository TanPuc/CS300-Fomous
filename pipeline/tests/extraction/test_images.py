from dataclasses import asdict
from hashlib import sha1
from io import BytesIO
from unittest.mock import Mock

import pytest
import requests
from PIL import Image

from extraction import config
from extraction.images import prepare_images
from retrieval.http import Fetcher


def _png(size):
    with BytesIO() as output:
        Image.new("RGBA", size, (20, 50, 80, 130)).save(output, "PNG")
        return output.getvalue()


def test_images_filter_skip_failures_resize_and_cache(post, tmp_path, monkeypatch, caplog):
    monkeypatch.setattr(config, "IMAGE_DIR", tmp_path)
    monkeypatch.setattr(config, "MAX_IMAGES_PER_POST", 1)
    monkeypatch.setattr(config, "MAX_IMAGE_DOWNLOAD_BYTES", 7000)
    urls = [
        "https://external.example/poster.png", "https://fbb.hcmus.edu.vn/anim.GIF?x=1",
        "ftp://fbb.hcmus.edu.vn/poster.png", *[
            f"https://fbb.hcmus.edu.vn/{name}.png"
            for name in ("failed", "tiny", "corrupt", "oversize", "good", "extra")
        ],
    ]
    original = _png((1600, 400))
    fetcher = Mock()
    fetcher.fetch_bytes.side_effect = [
        requests.Timeout(), _png((40, 400)), b"corrupt", b"a" * 7001, original,
    ]
    result = prepare_images(asdict(post) | {"image_urls": urls}, fetcher)
    assert len(result) == 1
    mime, content = result[0]
    assert mime == "image/jpeg"
    with Image.open(BytesIO(content)) as image:
        assert (image.format, image.mode, image.size) == ("JPEG", "RGB", (1280, 320))
    assert [call.args[0] for call in fetcher.fetch_bytes.call_args_list] == urls[3:8]
    assert caplog.text.count("Skipping image") == 4

    cache = tmp_path / post.source_site / sha1(urls[7].encode()).hexdigest()
    assert cache.read_bytes() == original
    fetcher.reset_mock()
    assert prepare_images(asdict(post) | {"image_urls": [urls[7]]}, fetcher) == result
    fetcher.fetch_bytes.assert_not_called()


@pytest.mark.parametrize("enabled, threshold", [(False, 1500), (True, 1)])
def test_image_settings_disable_downloads(post, monkeypatch, enabled, threshold):
    monkeypatch.setattr(config, "USE_IMAGES", enabled)
    monkeypatch.setattr(config, "IMAGE_TEXT_THRESHOLD", threshold)
    fetcher = Mock()
    assert prepare_images(asdict(post), fetcher) == []
    fetcher.fetch_bytes.assert_not_called()


def test_fetch_bytes_reuses_robots_and_bounds_stream(monkeypatch):
    fetcher = Fetcher("fbb")
    blocked = "https://fbb.hcmus.edu.vn/blocked"
    allowed = "https://fbb.hcmus.edu.vn/poster"
    robots = requests.Response()
    robots.status_code = 200
    robots._content = b"User-agent: *\nDisallow: /blocked"
    response = Mock(spec=requests.Response)
    response.status_code = 200
    response.__enter__ = Mock(return_value=response)
    response.__exit__ = Mock(return_value=False)
    response.iter_content.return_value = [b"123", b"456"]
    request = Mock(side_effect=[robots, response, response])
    monkeypatch.setattr(fetcher, "_request", request)
    with pytest.raises(ValueError, match="robots.txt"):
        fetcher.fetch_bytes(blocked, 10)
    assert fetcher.fetch_bytes(allowed, 6) == b"123456"
    with pytest.raises(ValueError, match="size limit"):
        fetcher.fetch_bytes(allowed, 5)
    assert request.call_args.args == (allowed,)
    assert request.call_args.kwargs == {"stream": True}
    assert response.__exit__.call_count == 2
