from .wordpress import WordPressAdapter


class EnvironmentAdapter(WordPressAdapter):
    name = "environment"
    categories = {188: "Thông báo chung"}
    source_note = "Environment (environment.hcmus.edu.vn)"
