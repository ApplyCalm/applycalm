import type { PrintableCv } from "@applycalm/resume-engine/print";

// Made-up data only (AGENTS.md, rule 8): one short CV in each script the app's own faces lack or
// hold no Arabic for, with the Latin words and marks such a CV mixes in.
interface Lines {
  readonly name: string;
  readonly title: string;
  readonly place: string;
  readonly summary: string;
  readonly headings: readonly [experience: string, skills: string];
  readonly role: string;
  readonly org: string;
  readonly dates: string;
  readonly bullets: readonly string[];
  readonly skills: readonly string[];
}

const cvOf = (language: string, direction: "ltr" | "rtl", lines: Lines): PrintableCv => ({
  template: "clean-classic",
  language,
  direction,
  name: lines.name,
  title: lines.title,
  contact: ["maya@example.com", "+44 7700 900481", lines.place],
  summary: lines.summary,
  skillsHeading: lines.headings[1],
  skills: lines.skills,
  sections: [
    {
      heading: lines.headings[0],
      entries: [{ title: lines.role, org: lines.org, dates: lines.dates, bullets: lines.bullets }],
    },
  ],
});

/** The CVs print-world.e2e.ts prints, by the name print-host.ts takes. */
export const WORLD_CVS = {
  ja: cvOf("ja", "ltr", {
    name: "春田 真矢",
    title: "フロントエンドエンジニア",
    place: "神奈川県横浜市",
    summary: "デザインシステムとアクセシビリティの分野で6年の経験があります。",
    headings: ["職歴", "スキル"],
    role: "開発部長",
    org: "株式会社ルーメン・アトラス",
    dates: "2019年から2022年",
    bullets: [
      "新しいページの公開にかかる時間を2週間から4日に短縮しました。",
      "「WCAG 2.2 AA」に全製品ページを対応させました（約300ページ）。",
    ],
    skills: ["TypeScript", "設計", "ﾃｽﾄ自動化"],
  }),
  zh: cvOf("zh-CN", "ltr", {
    name: "欧阳晓雨",
    title: "前端工程师",
    place: "江苏省南京市",
    summary: "拥有六年设计系统与无障碍界面经验，熟悉大型网站的性能优化。",
    headings: ["工作经历", "技能"],
    role: "高级前端工程师",
    org: "流明地图（上海）有限公司",
    dates: "2019年至2022年",
    bullets: ["将新页面的上线时间从两周缩短到四天。", "负责300个产品页面的“WCAG 2.2 AA”改造。"],
    skills: ["TypeScript", "组件设计", "单元测试"],
  }),
  zhHant: cvOf("zh-TW", "ltr", {
    name: "歐陽曉雨",
    title: "前端工程師",
    place: "臺北市",
    summary: "擁有六年設計系統與無障礙介面經驗，熟悉大型網站的效能調校。",
    headings: ["工作經歷", "技能"],
    role: "資深前端工程師",
    org: "流明地圖股份有限公司",
    dates: "2019年至2022年",
    bullets: ["將新頁面的上線時間從兩週縮短為四天。"],
    skills: ["TypeScript", "元件設計"],
  }),
  ko: cvOf("ko", "ltr", {
    name: "남궁하늘",
    title: "프런트엔드 엔지니어",
    place: "부산광역시",
    summary: "디자인 시스템과 접근성 분야에서 6년간 일했습니다.",
    headings: ["경력", "보유 기술"],
    role: "선임 엔지니어",
    org: "루멘 아틀라스(주)",
    dates: "2019년부터 2022년까지",
    bullets: ["새 페이지를 여는 데 걸리는 시간을 2주에서 4일로 줄였습니다."],
    skills: ["TypeScript", "접근성", "테스트 자동화"],
  }),
  hi: cvOf("hi", "ltr", {
    name: "माया श्रीवास्तव",
    title: "फ्रंटएंड इंजीनियर",
    place: "लखनऊ, उत्तर प्रदेश",
    summary: "डिज़ाइन सिस्टम और सुगम्य इंटरफ़ेस बनाने का छह वर्षों का अनुभव।",
    headings: ["कार्य अनुभव", "कौशल"],
    role: "वरिष्ठ इंजीनियर",
    org: "ल्यूमेन एटलस प्राइवेट लिमिटेड",
    dates: "2019 से 2022",
    bullets: ["नया पृष्ठ प्रकाशित करने का समय दो सप्ताह से घटाकर चार दिन किया।"],
    skills: ["TypeScript", "परीक्षण", "प्रदर्शन"],
  }),
  he: cvOf("he", "rtl", {
    name: "מאיה חדד",
    title: "מהנדסת צד לקוח",
    place: "חיפה",
    summary: "שש שנות ניסיון במערכות עיצוב ובממשקים נגישים.",
    headings: ["ניסיון תעסוקתי", "מיומנויות"],
    role: "מהנדסת בכירה",
    org: 'לומן אטלס בע"מ',
    dates: "2019 עד 2022",
    bullets: ["קיצרתי את זמן ההשקה של דף חדש משבועיים לארבעה ימים.", "Moved 300 pages to React."],
    skills: ["TypeScript", "נגישות", "בדיקות"],
  }),
  th: cvOf("th", "ltr", {
    name: "มายา ศรีสุข",
    title: "วิศวกรส่วนหน้า",
    place: "เชียงใหม่",
    summary: "มีประสบการณ์หกปีด้านระบบออกแบบและส่วนติดต่อที่ทุกคนเข้าถึงได้",
    headings: ["ประสบการณ์ทำงาน", "ทักษะ"],
    role: "วิศวกรอาวุโส",
    org: "บริษัท ลูเมน แอตลาส จำกัด",
    dates: "2019 ถึง 2022",
    bullets: ["ลดเวลาเผยแพร่หน้าใหม่จากสองสัปดาห์เหลือสี่วัน"],
    skills: ["TypeScript", "การทดสอบ", "การเข้าถึง"],
  }),
  el: cvOf("el", "ltr", {
    name: "Μάγια Χαντάντ",
    title: "Μηχανικός διεπαφών",
    place: "Θεσσαλονίκη",
    summary: "Έξι χρόνια εμπειρίας σε συστήματα σχεδίασης και προσβάσιμες διεπαφές.",
    headings: ["Επαγγελματική εμπειρία", "Δεξιότητες"],
    role: "Ανώτερη μηχανικός",
    org: "Λούμεν Άτλας Α.Ε.",
    dates: "2019 έως 2022",
    bullets: [
      "Μείωσα τον χρόνο δημοσίευσης μιας νέας σελίδας από δύο εβδομάδες σε τέσσερις ημέρες.",
    ],
    skills: ["TypeScript", "Προσβασιμότητα", "Δοκιμές"],
  }),
  ru: cvOf("ru", "ltr", {
    name: "Майя Щёголева",
    title: "Фронтенд-разработчик",
    place: "Екатеринбург",
    summary: "Шесть лет опыта в дизайн-системах и доступных интерфейсах.",
    headings: ["Опыт работы", "Навыки"],
    role: "Старший разработчик",
    org: "ООО «Люмен Атлас»",
    dates: "с 2019 по 2022",
    bullets: ["Сократила время выпуска новой страницы с двух недель до четырёх дней."],
    skills: ["TypeScript", "Доступность", "Тестирование"],
  }),
  uk: cvOf("uk", "ltr", {
    name: "Майя Ґалаґан",
    title: "Фронтенд-розробниця",
    place: "Львів",
    summary: "Шість років досвіду з дизайн-системами та доступними інтерфейсами.",
    headings: ["Досвід роботи", "Навички"],
    role: "Старша розробниця",
    org: "ТОВ «Люмен Атлас»",
    dates: "з 2019 до 2022",
    bullets: ["Скоротила час випуску нової сторінки з двох тижнів до чотирьох днів."],
    skills: ["TypeScript", "Доступність"],
  }),
  fa: cvOf("fa", "rtl", {
    name: "مایا حدادی",
    title: "مهندس رابط کاربری",
    place: "اصفهان",
    summary: "شش سال تجربه در طراحی رابط‌های دسترس‌پذیر.",
    headings: ["سوابق شغلی", "مهارت‌ها"],
    role: "مهندس ارشد",
    org: "شرکت لومن اطلس",
    dates: "۱۳۹۸ تا ۱۴۰۱",
    bullets: ["زمان انتشار یک صفحهٔ تازه را از دو هفته به چهار روز رساندم."],
    skills: ["TypeScript", "آزمون", "پژوهش"],
  }),
  bn: cvOf("bn", "ltr", {
    name: "মায়া সেনগুপ্ত",
    title: "ফ্রন্টএন্ড প্রকৌশলী",
    place: "চট্টগ্রাম",
    summary: "ডিজাইন সিস্টেম ও সহজগম্য ইন্টারফেসে ছয় বছরের অভিজ্ঞতা।",
    headings: ["কাজের অভিজ্ঞতা", "দক্ষতা"],
    role: "জ্যেষ্ঠ প্রকৌশলী",
    org: "লুমেন অ্যাটলাস লিমিটেড",
    dates: "2019 থেকে 2022",
    bullets: ["নতুন পৃষ্ঠা প্রকাশের সময় দুই সপ্তাহ থেকে চার দিনে নামিয়েছি।"],
    skills: ["TypeScript", "পরীক্ষা"],
  }),
  vi: cvOf("vi", "ltr", {
    name: "Nguyễn Thị Ánh Tuyết",
    title: "Kỹ sư giao diện",
    place: "Đà Nẵng",
    summary: "Sáu năm kinh nghiệm về hệ thống thiết kế và giao diện dễ tiếp cận.",
    headings: ["Kinh nghiệm làm việc", "Kỹ năng"],
    role: "Kỹ sư cao cấp",
    org: "Công ty Lumen Atlas",
    dates: "2019 đến 2022",
    bullets: ["Rút ngắn thời gian ra mắt trang mới từ hai tuần xuống còn bốn ngày."],
    skills: ["TypeScript", "Kiểm thử"],
  }),
} as const;
