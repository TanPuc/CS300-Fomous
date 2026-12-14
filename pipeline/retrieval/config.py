# Identity
USER_AGENT = "Fomous-retrieval/0.1 (student project; contact: trannghia07092006@gmail.com)"

# Politeness
REQUEST_DELAY_SECONDS = 5.0
REQUEST_TIMEOUT_SECONDS = 20
MAX_RETRIES = 3
RETRY_BACKOFF_SECONDS = 5.0
RESPECT_ROBOTS_TXT = True

# Volume
FIRST_RUN_LIMIT = 10
RUN_LIMIT = 10
SMOKE_LIMIT = 3

# Storage (relative to pipeline/)
DB_PATH = "data/retrieval.db"
RAW_DIR = "data/raw"
SMOKE_DB_PATH = "data/smoke.db"
SMOKE_RAW_DIR = "data/smoke_raw"

TIMEZONE = "Asia/Ho_Chi_Minh"

SITES = {
    "fbb": {
        "base_url": "https://fbb.hcmus.edu.vn",
        "sitemap_url": "https://fbb.hcmus.edu.vn/sitemap.xml",
        "delay_seconds": None,
        "enabled": True,
    },
    "hcmus_main": {
        "base_url": "https://hcmus.edu.vn",
        "delay_seconds": 10.0,
        "enabled": False,
    },
    "chemistry": {
        "base_url": "https://chemistry.hcmus.edu.vn",
        "delay_seconds": None,
        "enabled": False,
    },
}
