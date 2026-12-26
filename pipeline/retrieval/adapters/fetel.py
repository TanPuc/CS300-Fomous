from .wordpress import WordPressAdapter


class FetelAdapter(WordPressAdapter):
    name = "fetel"
    categories = {59: "Tuyển dụng, thực tập", 60: "Học bổng"}
    source_note = "FETEL (fetel.hcmus.edu.vn)"
