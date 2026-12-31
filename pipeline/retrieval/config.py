import os

# Identity
USER_AGENT = "Fomous-retrieval/0.1 (student project; contact: trannghia07092006@gmail.com)"

# Politeness
REQUEST_DELAY_SECONDS = float(os.environ.get("PIPELINE_REQUEST_DELAY_SECONDS", "5.0"))
REQUEST_TIMEOUT_SECONDS = 20
MAX_RETRIES = 3
RETRY_BACKOFF_SECONDS = float(os.environ.get("PIPELINE_RETRY_BACKOFF_SECONDS", "5.0"))
RESPECT_ROBOTS_TXT = os.environ.get("PIPELINE_RESPECT_ROBOTS_TXT", "true").lower() not in ("0", "false", "no")

# Volume
RUN_LIMIT = 100
LOOKBACK_DAYS = 14

# Storage (relative to pipeline/)
DB_PATH = "data/retrieval.db"
RAW_DIR = "data/raw"

TIMEZONE = "Asia/Ho_Chi_Minh"

SITES = {
    "math": {
        "base_url": "https://www.math.hcmus.edu.vn",
        "sitemap_url": None,
        "delay_seconds": None,
        "enabled": True,
    },
    "fetel": {
        "base_url": "https://fetel.hcmus.edu.vn",
        "sitemap_url": None,
        "delay_seconds": None,
        "enabled": True,
    },
    "mst": {
        "base_url": "https://mst.hcmus.edu.vn",
        "sitemap_url": None,
        "delay_seconds": None,
        "enabled": True,
    },
    "phys": {
        "base_url": "https://phys.hcmus.edu.vn",
        "sitemap_url": "https://phys.hcmus.edu.vn/sitemap.xml",
        "delay_seconds": None,
        "enabled": True,
    },
    "fbb": {
        "base_url": os.environ.get("PIPELINE_FBB_BASE_URL", "https://fbb.hcmus.edu.vn"),
        "sitemap_url": os.environ.get("PIPELINE_FBB_SITEMAP_URL", "https://fbb.hcmus.edu.vn/sitemap.xml"),
        "delay_seconds": None,
        "enabled": True,
    },
    "hcmus_main": {
        "base_url": "https://hcmus.edu.vn",
        "sitemap_url": None,
        "delay_seconds": 10.0,
        "enabled": True,
    },
    "environment": {
        "base_url": "https://environment.hcmus.edu.vn",
        "sitemap_url": None,
        "delay_seconds": None,
        "enabled": True,
    },
    "fis": {
        "base_url": "https://fis.hcmus.edu.vn",
        "sitemap_url": None,
        "delay_seconds": None,
        "enabled": True,
    },
    "geology": {
        "base_url": "https://geology.hcmus.edu.vn",
        "sitemap_url": None,
        "delay_seconds": None,
        "enabled": True,
    },
    # "chemistry": {
    #     "base_url": "https://chemistry.hcmus.edu.vn",
    #     "delay_seconds": None,
    #     "enabled": False,
    # },
}
