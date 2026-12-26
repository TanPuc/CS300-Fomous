from .wordpress import WordPressAdapter


class FisAdapter(WordPressAdapter):
    name = "fis"
    categories = {
        231: "Tin tức",
        89: "Hoạt động",
        216: "Học bổng",
        241: "Hợp tác doanh nghiệp",
        229: "Tuyển dụng",
    }
    source_note = "FIS (fis.hcmus.edu.vn)"
