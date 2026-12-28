from .wordpress import WordPressAdapter


class HcmusMainAdapter(WordPressAdapter):
    name = "hcmus_main"
    categories = {3: "Thông tin sinh viên"}
    default_tags = ("Thông tin sinh viên",)
    source_note = "HCMUS (hcmus.edu.vn)"
    cutoff_field = "after"
