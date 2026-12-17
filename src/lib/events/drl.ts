export const ALL_DRL_CODES = [
  "1.1",
  "1.2",
  "1.3",
  "1.4",
  "1.5",
  "1.6",
  "1.7",
  "1.8",
  "1.9",
  "2.1",
  "2.2",
  "3.1",
  "3.2",
  "3.3",
  "3.4",
  "3.5",
  "3.6",
  "3.7",
  "3.8",
  "3.9",
  "3.10",
  "3.11",
  "3.12",
  "3.13",
  "3.14",
  "4.1",
  "4.2",
  "4.3",
  "4.4",
  "4.5",
  "4.6",
  "4.7",
  "4.8",
  "5.1",
  "5.2",
  "5.3",
  "5.4",
  "5.5",
  "5.6",
  "5.7",
  "5.8",
  "5.9",
  "5.10",
  "5.11",
] as const;

export type DrlSubcategoryCode = (typeof ALL_DRL_CODES)[number];
export type DrlSectionNumber = 1 | 2 | 3 | 4 | 5;
export type DrlSectionId = `muc_${DrlSectionNumber}`;

export interface DrlPointOption {
  label: string;
  points: number;
}

export interface DrlSubcategory {
  code: DrlSubcategoryCode;
  section: DrlSectionNumber;
  criterionLabel: string;
  titleVi: string;
  titleEn: string;
  defaultPoints: number;
  minPoints: number;
  maxPoints: number;
  pointOptions: DrlPointOption[];
  eventCommon: boolean;
}

export interface DrlSection {
  section: DrlSectionNumber;
  id: DrlSectionId;
  labelVi: string;
  labelEn: string;
  maxSectionPoints: number;
  items: DrlSubcategory[];
}

export const DRL_SECTIONS: DrlSection[] = [
  {
    section: 1,
    id: "muc_1",
    labelVi: "Mục 1: Tham gia học tập và nghiên cứu khoa học",
    labelEn: "Section 1: Academic & Scientific Research",
    maxSectionPoints: 30,
    items: [
      {
        code: "1.1",
        section: 1,
        criterionLabel: "Tiêu chí 1",
        titleVi: "Không vi phạm Quy chế học vụ, Quy định khảo thí",
        titleEn: "No violations of academic or examination regulations",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "Đạt (+10 điểm)", points: 10 }],
        eventCommon: false,
      },
      {
        code: "1.2",
        section: 1,
        criterionLabel: "Tiêu chí 2",
        titleVi: "Điểm trung bình tích lũy trong học kỳ",
        titleEn: "Semester cumulative GPA tier",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 15,
        pointOptions: [
          { label: "5.0–<6.5 (+5)", points: 5 },
          { label: "6.5–<8.0 (+7)", points: 7 },
          { label: "8.0–<9.0 (+10)", points: 10 },
          { label: "9.0–10 (+15)", points: 15 },
        ],
        eventCommon: false,
      },
      {
        code: "1.3",
        section: 1,
        criterionLabel: "Tiêu chí 2",
        titleVi: "Giữ xếp loại Xuất sắc so với học kỳ trước đó",
        titleEn: "Maintain Excellent academic standing vs previous term",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 5,
        pointOptions: [{ label: "+5 điểm", points: 5 }],
        eventCommon: false,
      },
      {
        code: "1.4",
        section: 1,
        criterionLabel: "Tiêu chí 2",
        titleVi: "Tăng điểm trung bình tích lũy so với học kỳ trước đó",
        titleEn: "GPA improvement over previous semester",
        defaultPoints: 2,
        minPoints: 2,
        maxPoints: 10,
        pointOptions: [
          { label: "+0.1–<0.2 (+2)", points: 2 },
          { label: "+0.2–<0.4 (+4)", points: 4 },
          { label: "+0.4–<0.6 (+6)", points: 6 },
          { label: "+0.6–<0.8 (+8)", points: 8 },
          { label: "≥ +0.8 (+10)", points: 10 },
        ],
        eventCommon: false,
      },
      {
        code: "1.5",
        section: 1,
        criterionLabel: "Tiêu chí 3",
        titleVi:
          "Là tác giả đề tài nghiên cứu khoa học (khóa luận, tiểu luận, cuộc thi NCKH từ cấp Khoa trở lên)",
        titleEn:
          "Author of a scientific research project or competition (Faculty level or higher)",
        defaultPoints: 15,
        minPoints: 15,
        maxPoints: 15,
        pointOptions: [{ label: "+15 điểm / đề tài", points: 15 }],
        eventCommon: true,
      },
      {
        code: "1.6",
        section: 1,
        criterionLabel: "Tiêu chí 3",
        titleVi:
          "Tham gia cuộc thi học thuật từ cấp Khoa trở lên (hoàn tất vòng đầu tiên)",
        titleEn:
          "Participate in an academic competition at Faculty level or higher (complete round 1)",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 5,
        pointOptions: [{ label: "+5 điểm / cuộc thi", points: 5 }],
        eventCommon: true,
      },
      {
        code: "1.7",
        section: 1,
        criterionLabel: "Tiêu chí 3",
        titleVi:
          "Thành viên Ban tổ chức / Cộng tác viên cuộc thi học thuật từ cấp Khoa trở lên",
        titleEn:
          "Organizing committee or collaborator for an academic competition (Faculty+)",
        defaultPoints: 10,
        minPoints: 5,
        maxPoints: 10,
        pointOptions: [
          { label: "Cộng tác viên (+5)", points: 5 },
          { label: "Ban tổ chức (+10)", points: 10 },
        ],
        eventCommon: true,
      },
      {
        code: "1.8",
        section: 1,
        criterionLabel: "Tiêu chí 3",
        titleVi:
          "Sinh hoạt thường xuyên tại câu lạc bộ học thuật, phòng thí nghiệm, thư viện (≥ 3 lần/tháng)",
        titleEn:
          "Regular participation in academic clubs, labs, or library sessions (≥ 3x/month)",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 5,
        pointOptions: [{ label: "+5 điểm / học kỳ", points: 5 }],
        eventCommon: true,
      },
      {
        code: "1.9",
        section: 1,
        criterionLabel: "Tiêu chí 3",
        titleVi:
          "Tham gia hoặc tổ chức sinh hoạt, hội thảo chuyên đề học thuật, kỹ năng, NCKH, tư vấn hướng nghiệp",
        titleEn:
          "Attend or organize academic seminars, skill workshops, research talks, or career counseling",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 5,
        pointOptions: [{ label: "+5 điểm / hoạt động", points: 5 }],
        eventCommon: true,
      },
    ],
  },
  {
    section: 2,
    id: "muc_2",
    labelVi: "Mục 2: Chấp hành nội quy, quy chế và các quy định trong Nhà trường",
    labelEn: "Section 2: University Rules & Regulations Compliance",
    maxSectionPoints: 20,
    items: [
      {
        code: "2.1",
        section: 2,
        criterionLabel: "Tiêu chí 4",
        titleVi: "Không vi phạm nội quy, quy chế, quy định của Nhà trường",
        titleEn: "No violations of university rules and regulations",
        defaultPoints: 15,
        minPoints: 15,
        maxPoints: 15,
        pointOptions: [{ label: "+15 điểm", points: 15 }],
        eventCommon: false,
      },
      {
        code: "2.2",
        section: 2,
        criterionLabel: "Tiêu chí 4",
        titleVi: "Tham gia đánh giá trên 50% số môn đã đăng ký trong học kỳ",
        titleEn: "Complete course evaluations for >50% of registered subjects",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 5,
        pointOptions: [{ label: "+5 điểm", points: 5 }],
        eventCommon: false,
      },
    ],
  },
  {
    section: 3,
    id: "muc_3",
    labelVi:
      "Mục 3: Hoạt động chính trị–xã hội, văn hóa–văn nghệ, thể dục–thể thao & Quảng bá hình ảnh",
    labelEn: "Section 3: Political-Social, Cultural, Sports & Campus Branding",
    maxSectionPoints: 25,
    items: [
      {
        code: "3.1",
        section: 3,
        criterionLabel: "Tiêu chí 5–6",
        titleVi:
          "Tham gia cuộc thi chính trị, Mác-Lênin, tư tưởng HCM, lịch sử, văn hóa–văn nghệ, thể dục–thể thao",
        titleEn:
          "Participate in political, history, cultural/arts, or sports competitions",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 10,
        pointOptions: [
          { label: "Cấp Khoa (+5)", points: 5 },
          { label: "Cấp Trường trở lên (+10)", points: 10 },
        ],
        eventCommon: true,
      },
      {
        code: "3.2",
        section: 3,
        criterionLabel: "Tiêu chí 5–6",
        titleVi:
          "Nhận giấy chứng nhận danh hiệu sức khỏe thể chất trong ngày hội TDTT (chạy bộ, Thanh niên khỏe...)",
        titleEn:
          "Earn physical fitness certificate in campus sports days / running events",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 5,
        pointOptions: [{ label: "+5 điểm", points: 5 }],
        eventCommon: true,
      },
      {
        code: "3.3",
        section: 3,
        criterionLabel: "Tiêu chí 5–6",
        titleVi: "Tham gia các đợt huy động lực lượng cấp Trường, cấp Khoa",
        titleEn: "Participate in University or Faculty mobilization events",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 5,
        pointOptions: [{ label: "+5 điểm / hoạt động", points: 5 }],
        eventCommon: true,
      },
      {
        code: "3.4",
        section: 3,
        criterionLabel: "Tiêu chí 5–6",
        titleVi:
          "Thành viên tích cực CLB sở thích cấp Khoa trở lên hoặc đội/nhóm giữ an ninh trật tự",
        titleEn:
          "Active member of a hobby club (Faculty+) or campus safety team",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 5,
        pointOptions: [{ label: "+5 điểm", points: 5 }],
        eventCommon: true,
      },
      {
        code: "3.5",
        section: 3,
        criterionLabel: "Tiêu chí 5–6",
        titleVi:
          "Tham gia các hoạt động cấp lớp (xác nhận của Ban cán sự lớp / Chi đoàn / Chi hội)",
        titleEn: "Participate in class-level student union / chapter activities",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 5,
        pointOptions: [{ label: "+5 điểm / hoạt động", points: 5 }],
        eventCommon: true,
      },
      {
        code: "3.6",
        section: 3,
        criterionLabel: "Tiêu chí 5–6",
        titleVi:
          "Thành viên đội tuyển cấp Trường trở lên (quy mô ≥ 4 đội tham dự)",
        titleEn:
          "University-level representative team member (≥ 4 participating teams)",
        defaultPoints: 15,
        minPoints: 15,
        maxPoints: 15,
        pointOptions: [{ label: "+15 điểm", points: 15 }],
        eventCommon: true,
      },
      {
        code: "3.7",
        section: 3,
        criterionLabel: "Tiêu chí 6",
        titleVi: "Không có hành vi vi phạm hoặc che giấu các tệ nạn xã hội",
        titleEn: "No involvement in or concealment of social vices",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "+10 điểm", points: 10 }],
        eventCommon: false,
      },
      {
        code: "3.8",
        section: 3,
        criterionLabel: "Tiêu chí 7",
        titleVi:
          "Tham gia các đợt hoạt động tư vấn tuyển sinh, hội thảo việc làm từ cấp Khoa trở lên",
        titleEn:
          "Participate in admissions counseling or job fair / career workshops (Faculty+)",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 5,
        pointOptions: [{ label: "+5 điểm / đợt", points: 5 }],
        eventCommon: true,
      },
      {
        code: "3.9",
        section: 3,
        criterionLabel: "Tiêu chí 7",
        titleVi:
          "Tham gia cuộc thi, chương trình tìm hiểu lịch sử Nhà trường, ĐHQG-HCM và các tổ chức đoàn thể",
        titleEn:
          "Join programs/contests on HCMUS, VNU-HCM, and student union history",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 5,
        pointOptions: [{ label: "+5 điểm / hoạt động", points: 5 }],
        eventCommon: true,
      },
      {
        code: "3.10",
        section: 3,
        criterionLabel: "Tiêu chí 7",
        titleVi:
          "Đóng góp ý kiến văn bản quy phạm pháp luật, nội quy, chương trình đối thoại với lãnh đạo",
        titleEn:
          "Contribute policy feedback or participate in student-leadership dialogues",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 5,
        pointOptions: [{ label: "+5 điểm / đợt", points: 5 }],
        eventCommon: true,
      },
      {
        code: "3.11",
        section: 3,
        criterionLabel: "Tiêu chí 7",
        titleVi:
          "Tác giả/đồng tác giả sản phẩm truyền thông quảng bá hình ảnh Trường ĐH KHTN / ĐHQG-HCM",
        titleEn:
          "Author/co-author official media project promoting HCMUS / VNU-HCM",
        defaultPoints: 15,
        minPoints: 15,
        maxPoints: 15,
        pointOptions: [{ label: "+15 điểm / dự án", points: 15 }],
        eventCommon: true,
      },
      {
        code: "3.12",
        section: 3,
        criterionLabel: "Tiêu chí 7",
        titleVi:
          "Đại biểu chính thức được Trường/ĐHQG-HCM cử tham gia giao lưu, trao đổi văn hóa/học thuật quốc tế",
        titleEn:
          "Official university delegate for international cultural/academic exchange",
        defaultPoints: 15,
        minPoints: 15,
        maxPoints: 15,
        pointOptions: [{ label: "+15 điểm / hoạt động", points: 15 }],
        eventCommon: true,
      },
      {
        code: "3.13",
        section: 3,
        criterionLabel: "Tiêu chí 7",
        titleVi:
          "Đại biểu tự ứng tuyển tham gia giao lưu, trao đổi văn hóa, học thuật, hội thảo khoa học quốc tế",
        titleEn:
          "Self-nominated delegate at international cultural/academic conferences",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "+10 điểm / hoạt động", points: 10 }],
        eventCommon: true,
      },
      {
        code: "3.14",
        section: 3,
        criterionLabel: "Tiêu chí 7",
        titleVi:
          "Thành viên Ban tổ chức / Cộng tác viên các hoạt động thuộc mục 3.1–3.13",
        titleEn:
          "Organizing committee / collaborator for activities in 3.1–3.13",
        defaultPoints: 5,
        minPoints: 3,
        maxPoints: 10,
        pointOptions: [
          { label: "CTV cấp Khoa (+3)", points: 3 },
          { label: "BTC cấp Lớp/Khoa (+5)", points: 5 },
          { label: "CTV cấp Trường+ (+5)", points: 5 },
          { label: "BTC cấp Trường+ (+10)", points: 10 },
        ],
        eventCommon: true,
      },
    ],
  },
  {
    section: 4,
    id: "muc_4",
    labelVi: "Mục 4: Hành động hướng đến xây dựng và phát triển cộng đồng",
    labelEn: "Section 4: Community Building & Volunteering",
    maxSectionPoints: 25,
    items: [
      {
        code: "4.1",
        section: 4,
        criterionLabel: "Tiêu chí 8",
        titleVi: "Không vi phạm pháp luật và các văn bản quy phạm pháp luật",
        titleEn: "Full compliance with national laws and legal regulations",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "+10 điểm", points: 10 }],
        eventCommon: false,
      },
      {
        code: "4.2",
        section: 4,
        criterionLabel: "Tiêu chí 9",
        titleVi: "Tham gia hiến máu tình nguyện (có giấy chứng nhận)",
        titleEn: "Voluntary blood donation (with certificate)",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "+10 điểm", points: 10 }],
        eventCommon: true,
      },
      {
        code: "4.3",
        section: 4,
        criterionLabel: "Tiêu chí 9",
        titleVi:
          "Tình nguyện viên hoạt động/chương trình tình nguyện vì cộng đồng từ cấp Lớp trở lên",
        titleEn:
          "Volunteer in community service activities (Class level or higher)",
        defaultPoints: 5,
        minPoints: 5,
        maxPoints: 15,
        pointOptions: [
          { label: "Ngắn hạn < 24h (+5)", points: 5 },
          { label: "Trung hạn 24h–<1 tuần (+10)", points: 10 },
          { label: "Dài hạn ≥ 1 tuần (+15)", points: 15 },
        ],
        eventCommon: true,
      },
      {
        code: "4.4",
        section: 4,
        criterionLabel: "Tiêu chí 9",
        titleVi: "Thành viên Ban tổ chức / Cộng tác viên hoạt động tình nguyện",
        titleEn: "Organizer or collaborator for volunteering activities",
        defaultPoints: 5,
        minPoints: 3,
        maxPoints: 10,
        pointOptions: [
          { label: "CTV cấp Khoa (+3)", points: 3 },
          { label: "BTC cấp Lớp/Khoa (+5)", points: 5 },
          { label: "CTV cấp Trường+ (+5)", points: 5 },
          { label: "BTC cấp Trường+ (+10)", points: 10 },
        ],
        eventCommon: true,
      },
      {
        code: "4.5",
        section: 4,
        criterionLabel: "Tiêu chí 9",
        titleVi:
          "Tham gia các hoạt động quyên góp do các tổ chức, đơn vị trong Nhà trường phát động",
        titleEn:
          "Participate in fundraising drives launched by university organizations",
        defaultPoints: 3,
        minPoints: 3,
        maxPoints: 3,
        pointOptions: [{ label: "+3 điểm / đợt", points: 3 }],
        eventCommon: true,
      },
      {
        code: "4.6",
        section: 4,
        criterionLabel: "Tiêu chí 10",
        titleVi:
          "Tham gia cuộc thi, chương trình tuyên truyền Hiến pháp, pháp luật, đẩy lùi tệ nạn, phòng dịch",
        titleEn:
          "Participate in civic law, public health, and social awareness campaigns",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "+10 điểm / hoạt động", points: 10 }],
        eventCommon: true,
      },
      {
        code: "4.7",
        section: 4,
        criterionLabel: "Tiêu chí 10",
        titleVi:
          "Hoàn thành tốt nhiệm vụ trở lên trong vai trò Ban cán sự lớp năm học",
        titleEn: "Good performance as Class Committee officer",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "+10 điểm / học kỳ", points: 10 }],
        eventCommon: false,
      },
      {
        code: "4.8",
        section: 4,
        criterionLabel: "Tiêu chí 10",
        titleVi:
          "Đoàn viên hoàn thành xuất sắc nhiệm vụ hoặc Đảng viên hoàn thành tốt nhiệm vụ",
        titleEn: "Outstanding Youth Union / Party member evaluation",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "+10 điểm / học kỳ", points: 10 }],
        eventCommon: false,
      },
    ],
  },
  {
    section: 5,
    id: "muc_5",
    labelVi: "Mục 5: Các nội dung khuyến khích cộng thêm",
    labelEn: "Section 5: Bonus Achievements & Commendations",
    maxSectionPoints: 30,
    items: [
      {
        code: "5.1",
        section: 5,
        criterionLabel: "Tiêu chí 11",
        titleVi:
          "Thành tích đặc biệt trong học tập, rèn luyện và nhận hình thức khen thưởng (Huy chương, Bằng khen, Giấy khen)",
        titleEn:
          "Special achievement medals, certificates of merit, or commendations",
        defaultPoints: 10,
        minPoints: 5,
        maxPoints: 20,
        pointOptions: [
          { label: "Giấy khen cấp xã+ (+5)", points: 5 },
          { label: "Giấy khen Hiệu trưởng (+10)", points: 10 },
          { label: "Bằng khen Đoàn thể (+10)", points: 10 },
          { label: "Bằng khen ĐHQG / Tỉnh (+15)", points: 15 },
          { label: "Huy chương Quốc gia (+15)", points: 15 },
          { label: "Huy chương Quốc tế (+20)", points: 20 },
        ],
        eventCommon: true,
      },
      {
        code: "5.2",
        section: 5,
        criterionLabel: "Tiêu chí 11",
        titleVi:
          "Đạt giải thưởng trong các cuộc thi, sân chơi từ cấp Khoa trở lên",
        titleEn:
          "Win prizes in competitions or contests from Faculty level upward",
        defaultPoints: 5,
        minPoints: 3,
        maxPoints: 5,
        pointOptions: [
          { label: "Giải Nhì / Ba / KK / Phụ (+3)", points: 3 },
          { label: "Vô địch / Đặc biệt / Nhất (+5)", points: 5 },
        ],
        eventCommon: true,
      },
      {
        code: "5.3",
        section: 5,
        criterionLabel: "Tiêu chí 11",
        titleVi:
          "Thành viên đội tuyển Olympic / thi học thuật cấp Thành trở lên hoặc đạt giải NCKH/sáng tạo/khởi nghiệp cấp Thành+",
        titleEn:
          "City-level+ Olympiad / academic team member or research/startup awardee",
        defaultPoints: 15,
        minPoints: 15,
        maxPoints: 15,
        pointOptions: [{ label: "+15 điểm", points: 15 }],
        eventCommon: true,
      },
      {
        code: "5.4",
        section: 5,
        criterionLabel: "Tiêu chí 11",
        titleVi:
          "Tác giả/đồng tác giả bài báo khoa học đăng trên tạp chí quốc tế uy tín",
        titleEn:
          "Author/co-author of scientific paper in reputable international journal",
        defaultPoints: 25,
        minPoints: 25,
        maxPoints: 25,
        pointOptions: [{ label: "+25 điểm / bài", points: 25 }],
        eventCommon: true,
      },
      {
        code: "5.5",
        section: 5,
        criterionLabel: "Tiêu chí 11",
        titleVi:
          "Tác giả/đồng tác giả bài báo tạp chí khoa học trong nước uy tín hoặc kỷ yếu hội thảo cấp Quốc gia",
        titleEn:
          "Author/co-author in reputable domestic journal or national conference proceedings",
        defaultPoints: 15,
        minPoints: 15,
        maxPoints: 15,
        pointOptions: [{ label: "+15 điểm / bài", points: 15 }],
        eventCommon: true,
      },
      {
        code: "5.6",
        section: 5,
        criterionLabel: "Tiêu chí 11",
        titleVi:
          "Đạt giải thưởng của tổ chức chính phủ, phi chính phủ, đa quốc gia",
        titleEn:
          "Award from governmental, NGO, or multinational organizations",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "+10 điểm / giải", points: 10 }],
        eventCommon: true,
      },
      {
        code: "5.7",
        section: 5,
        criterionLabel: "Tiêu chí 12",
        titleVi:
          "Nhận học bổng vượt khó, phấn đấu vươn lên trong học tập và cuộc sống",
        titleEn: "Hardship/resilience scholarship or Faculty Council nomination",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "+10 điểm / học kỳ", points: 10 }],
        eventCommon: false,
      },
      {
        code: "5.8",
        section: 5,
        criterionLabel: "Tiêu chí 13",
        titleVi: "Sinh viên mồ côi cả cha lẫn mẹ",
        titleEn: "Special circumstances: orphaned student",
        defaultPoints: 20,
        minPoints: 20,
        maxPoints: 20,
        pointOptions: [{ label: "+20 điểm / học kỳ", points: 20 }],
        eventCommon: false,
      },
      {
        code: "5.9",
        section: 5,
        criterionLabel: "Tiêu chí 13",
        titleVi: "Sinh viên khuyết tật, khó khăn trong đi lại và sinh hoạt",
        titleEn: "Special circumstances: student with mobility/living disabilities",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "+10 điểm / học kỳ", points: 10 }],
        eventCommon: false,
      },
      {
        code: "5.10",
        section: 5,
        criterionLabel: "Tiêu chí 13",
        titleVi: "Hộ nghèo, hộ cận nghèo theo quy định Bộ GD&ĐT",
        titleEn: "Special circumstances: low-income household policy support",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "+10 điểm / học kỳ", points: 10 }],
        eventCommon: false,
      },
      {
        code: "5.11",
        section: 5,
        criterionLabel: "Tiêu chí 13",
        titleVi: "Được miễn giảm học phí (ngoài các mục 5.8–5.10)",
        titleEn: "Special circumstances: tuition exemption/reduction",
        defaultPoints: 10,
        minPoints: 10,
        maxPoints: 10,
        pointOptions: [{ label: "+10 điểm / học kỳ", points: 10 }],
        eventCommon: false,
      },
    ],
  },
];

const subcategoryMap = new Map<string, DrlSubcategory>();
const sectionByNumber = new Map<DrlSectionNumber, DrlSection>();

for (const section of DRL_SECTIONS) {
  sectionByNumber.set(section.section, section);
  for (const item of section.items) {
    subcategoryMap.set(item.code, item);
  }
}

export function isDrlSubcategoryCode(
  value: unknown,
): value is DrlSubcategoryCode {
  return typeof value === "string" && subcategoryMap.has(value);
}

export function getDrlSubcategory(
  code: string | null | undefined,
): DrlSubcategory | null {
  if (!code) return null;
  return subcategoryMap.get(code) ?? null;
}

export function getDrlSectionForCode(
  code: string | null | undefined,
): DrlSection | null {
  const sub = getDrlSubcategory(code);
  if (!sub) return null;
  return sectionByNumber.get(sub.section) ?? null;
}

export function validateDrlSelection(
  code: string | null | undefined,
  points: number | null | undefined,
): { valid: boolean; error?: string } {
  if (!code || !isDrlSubcategoryCode(code)) {
    return {
      valid: false,
      error: "Select an official HCMUS ĐRL subcategory (e.g., 1.9, 3.1, 4.3).",
    };
  }
  const section = getDrlSectionForCode(code)!;
  if (
    typeof points !== "number" ||
    !Number.isInteger(points) ||
    points < 1 ||
    points > section.maxSectionPoints
  ) {
    return {
      valid: false,
      error: `ĐRL points for Mục ${section.section} must be a whole number between 1 and ${section.maxSectionPoints}.`,
    };
  }
  return { valid: true };
}

export function formatDrlBadgeText(
  code: string | null | undefined,
  points: number | null | undefined,
): string {
  if (code && points) return `DRL · ${code} (+${points})`;
  if (code) return `DRL · ${code}`;
  if (points) return `DRL (+${points})`;
  return "DRL";
}
