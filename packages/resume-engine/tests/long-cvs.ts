// Made-up CVs (AGENTS.md, rule 8) that strain a template: several pages, long names, English terms
// in Arabic lines, and no summary or skills. The DOCX tests here and the desktop app's PDF tests
// read each one back.
import type { PrintableCv } from "../src/print.ts";

type Written = Omit<PrintableCv, "template">;

const ENGLISH: Written = {
  language: "en",
  direction: "ltr",
  name: "Wilhelmina Oluwaseun Featherstonehaugh-Papadopoulos de la Fuente y Montgomery",
  title: "Principal engineer for accessible interfaces, design systems and internal tools",
  contact: [
    "wilhelmina.featherstonehaugh-papadopoulos@example.com",
    "+44 7700 900481",
    "Newcastle upon Tyne, United Kingdom",
    "example.com/wilhelmina/portfolio",
  ],
  summary:
    "Engineer with sixteen years of design systems and accessible interfaces. Leads small teams, writes the guides they keep, and measures each change with the people who use the page.",
  skillsHeading: "Skills",
  skills: ["TypeScript", "React", "WCAG 2.2", "C++", "Node.js", "CI/CD", "User research"],
  sections: [
    {
      heading: "Experience",
      entries: Array.from({ length: 16 }, (_, at) => ({
        title: `Senior engineer ${at + 1}, interface platform and shared components`,
        org: `The Very Long and Properly Registered Trading Company No. ${at + 1} Ltd.`,
        dates: `${2006 + at} to ${2007 + at}`,
        bullets: [
          `Cut the time to ship page ${at + 1} from two weeks to four days, with a kit of parts that the designers and the engineers of the company both keep and that ${at + 2} teams now build from.`,
          `Brought ${at + 3} products to WCAG 2.2 AA (95% of pages in the first year).`,
          `Answered questions from ${at + 4},000 shops.`,
        ],
      })),
    },
    {
      heading: "Education",
      entries: [
        {
          title: "BSc Computer Science",
          org: "University of Leeds",
          dates: "2002 to 2006",
          bullets: [],
        },
      ],
    },
  ],
};

const ARABIC: Written = {
  language: "ar",
  direction: "rtl",
  name: "عبد الرحمن عبد العزيز عبد اللطيف الإسكندراني المنصوري آل عبد الوهاب",
  title: "مهندس واجهات أول لأنظمة التصميم وإتاحة الوصول بخبرة في React وTypeScript",
  contact: [
    "abdelrahman.alexandrani@example.com",
    "+44 7700 900481",
    "الإسكندرية، مصر",
    "example.com/abdelrahman",
  ],
  summary:
    "مهندس واجهات لديه ستة عشر عامًا من الخبرة في أنظمة التصميم وإتاحة الوصول، يقود فرقًا صغيرة تعمل بلغة TypeScript وإطار React Native، ويكتب الأدلة التي تحتفظ بها.",
  skillsHeading: "المهارات",
  skills: ["TypeScript", "React Native", "إتاحة الوصول", "C++", "بحوث المستخدمين"],
  sections: [
    {
      heading: "الخبرة",
      entries: Array.from({ length: 16 }, (_, at) => ({
        title: `مهندس واجهات ${at + 1} لمنصة المكوّنات المشتركة`,
        org: at % 2 === 0 ? `Corvid Studio ${at + 1} Ltd.` : `شركة النيل للبرمجيات ${at + 1}`,
        dates: `${2006 + at} إلى ${2007 + at}`,
        bullets: [
          `قلّصت وقت إطلاق الصفحة ${at + 1} من أسبوعين إلى أربعة أيام بمكتبة مكوّنات React يحتفظ بها المصممون والمهندسون في الشركة، وتبني منها الآن ${at + 2} فرق.`,
          `رفعت توافق ${at + 3} منتجات مع معيار WCAG 2.2 AA خلال السنة الأولى.`,
          "Kept the English release notes short.",
        ],
      })),
    },
    {
      heading: "التعليم",
      entries: [
        {
          title: "بكالوريوس علوم الحاسوب",
          org: "جامعة الإسكندرية",
          dates: "2002 إلى 2006",
          bullets: [],
        },
      ],
    },
  ],
};

/** A CV of a person who has filled in little: no summary, no skills and one job without a line. */
const bare = (cv: Written, name: string): Written => ({
  ...cv,
  name,
  summary: "",
  skills: [],
  sections: cv.sections.slice(1),
});

export const LONG_CVS = {
  long: ENGLISH,
  longArabic: ARABIC,
  bare: bare(ENGLISH, "Rana Example"),
  bareArabic: bare(ARABIC, "رنا مثال"),
} as const;

/** The CV's lines as a reader should get them, each job's title, organisation and dates as one. */
export function linesOf(cv: Written): string[] {
  return [
    cv.name,
    cv.title,
    ...cv.contact,
    ...(cv.summary === "" ? [] : [cv.summary]),
    ...cv.sections.flatMap((section) => [
      section.heading,
      ...section.entries.flatMap((entry) => [
        `${entry.title} ${entry.org} ${entry.dates}`,
        ...entry.bullets,
      ]),
    ]),
    ...(cv.skills.length === 0 ? [] : [cv.skillsHeading, ...cv.skills]),
  ];
}
