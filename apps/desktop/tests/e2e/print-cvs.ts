import type { PrintableCv, PrintableEntry } from "@applycalm/resume-engine/print";
import { LONG_CVS } from "../../../../packages/resume-engine/tests/long-cvs.ts";
import { WORLD_CVS } from "./print-cvs-world.ts";

// Made-up data only (AGENTS.md, rule 8).
const ROLE: PrintableEntry = {
  title: "Frontend engineer",
  org: "Corvid Studio",
  dates: "2019 to 2022",
  bullets: [
    "Built the kit of Figma parts and React components the studio's designers and engineers shared.",
    "Cut the time to ship a new page from two weeks to four days.",
    "Brought every product page to WCAG 2.2 AA.",
  ],
};

const DESIGNER: PrintableEntry = {
  title: "Web designer",
  org: "Pale Moth Press",
  dates: "2018 to 2019",
  bullets: ["Designed and built the press's catalogue of 300 titles, with a page for each book."],
};

const ENGLISH: PrintableCv = {
  template: "clean-classic",
  language: "en",
  direction: "ltr",
  name: "Maya Haddad",
  title: "Frontend engineer",
  contact: ["maya@example.com", "+44 7700 900481", "Manchester"],
  summary:
    "Frontend engineer with six years of design systems and accessible interfaces, most recently leading the component library at Corvid Studio.",
  skillsHeading: "Skills",
  skills: ["TypeScript", "React", "Accessibility", "Figma"],
  sections: [
    {
      heading: "Experience",
      // Enough jobs to run onto a second page.
      entries: Array.from({ length: 14 }, (_, at) => ({
        ...(at % 2 === 0 ? ROLE : DESIGNER),
        dates: String(2009 + at),
      })),
    },
    {
      heading: "Education",
      entries: [
        {
          title: "BSc Computer Science",
          org: "University of Leeds",
          dates: "2005 to 2009",
          bullets: [],
        },
      ],
    },
  ],
};

const HOSTILE: PrintableCv = {
  ...ENGLISH,
  sections: [
    {
      heading: "Experience",
      entries: [
        { ...ROLE, bullets: ['Wrote <b>bold</b> & <img src="https://example.com/x.png">'] },
      ],
    },
  ],
};

const ARABIC: PrintableCv = {
  template: "clean-classic",
  language: "ar",
  direction: "rtl",
  name: "مايا حداد",
  title: "مطوّرة واجهات",
  contact: ["maya@example.com", "+44 7700 900481", "مانشستر"],
  summary: "مطوّرة واجهات لديها ست سنوات من الخبرة في أنظمة التصميم.",
  skillsHeading: "المهارات",
  skills: ["TypeScript", "React"],
  sections: [
    {
      heading: "الخبرة",
      entries: [
        {
          title: "مطوّرة واجهات",
          org: "Corvid Studio",
          dates: "2019 إلى 2022",
          bullets: ["قلّصت وقت إطلاق صفحة جديدة من أسبوعين إلى أربعة أيام."],
        },
      ],
    },
  ],
};

/** An Arabic CV with English lines among it, as a person who worked in English may keep. */
const MIXED: PrintableCv = {
  ...ARABIC,
  title: "Frontend engineer",
  summary: "Frontend engineer with six years of design systems.",
  skills: ["TypeScript", "React", "C++"],
  sections: [
    {
      heading: "الخبرة",
      entries: [
        {
          title: "مطوّرة واجهات",
          org: "Corvid Studio Ltd.",
          dates: "2019 إلى 2022",
          bullets: [
            "Cut the time to ship a new page from two weeks to four days.",
            "قلّصت وقت إطلاق صفحة جديدة من أسبوعين إلى أربعة أيام.",
          ],
        },
      ],
    },
  ],
};

/** A CV of so many short sections that in every template some page ends at a heading. */
const SECTIONS: PrintableCv = {
  ...ENGLISH,
  sections: Array.from({ length: 60 }, (_, at) => ({
    heading: `Part ${at + 1}`,
    entries: [{ ...DESIGNER, bullets: ROLE.bullets.slice(at % 4) }],
  })),
};

// 36 wide letters and hyphens, which no template's line can hold.
export const WIDE_WORD = "WWWWWWWWWWW-MMMMMMMMMMMM-WWWWWWWWWWW";

/** The CVs print-cv.e2e.ts prints, by the name print-host.ts takes. */
export const PRINT_CVS = {
  english: ENGLISH,
  hostile: HOSTILE,
  arabic: ARABIC,
  mixed: MIXED,
  sections: SECTIONS,
  wideName: { ...ENGLISH, name: `Rana ${WIDE_WORD}` },
  wideNameArabic: { ...ARABIC, name: `رنا ${WIDE_WORD}` },
  long: { ...LONG_CVS.long, template: "clean-classic" },
  longArabic: { ...LONG_CVS.longArabic, template: "clean-classic" },
  bare: { ...LONG_CVS.bare, template: "clean-classic" },
  bareArabic: { ...LONG_CVS.bareArabic, template: "clean-classic" },
  ...WORLD_CVS,
} as const;

export type PrintCvName = keyof typeof PRINT_CVS;

export const isPrintCvName = (name: string): name is PrintCvName => Object.hasOwn(PRINT_CVS, name);
