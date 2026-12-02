// Made-up data for the CV import pages (AGENTS.md, rule 8): Maya adds an older design CV, in English
// and in Arabic, and a scan that holds only pictures of text.

import type { ImportReview } from "../../../shared/import-review.ts";
import type { ImportFile } from "../../cv-import/view.ts";

const ENGLISH_FILE = "maya-haddad-design.pdf";
const ARABIC_FILE = "مايا-حداد-تصميم.docx";

/** The files read, before the person presses Find entries. */
export const READY_FILES: readonly ImportFile[] = [
  { id: "1", name: ENGLISH_FILE, kind: "PDF", kilobytes: 184, state: "read" },
  { id: "2", name: ARABIC_FILE, kind: "DOCX", kilobytes: 41, state: "read" },
];

/** The agent's run: every file read is sorted at once, and a scan of pictures is left out. */
export const FILES: readonly ImportFile[] = [
  { id: "1", name: ENGLISH_FILE, kind: "PDF", kilobytes: 184, state: "sorting" },
  { id: "2", name: ARABIC_FILE, kind: "DOCX", kilobytes: 41, state: "sorting" },
  { id: "3", name: "cv-scan-2017.pdf", kind: "PDF", kilobytes: 2256, state: "pictures" },
];

/** The version of Codex ApplyCalm runs, which a refusal names. */
export const CODEX_VERSION = "0.173.0";

/** Where a person's Codex settings send its runs, when not to OpenAI. */
export const OTHER_PROVIDER = "https://llm.example.com/v1";

/** Each way a file can fail, beside one that was read, for the page of those states. */
export const PROBLEM_FILES: readonly ImportFile[] = [
  { id: "4", name: ENGLISH_FILE, kind: "PDF", kilobytes: 184, state: "read" },
  { id: "5", name: "cv-2019-old.pdf", kind: "PDF", kilobytes: 96, state: "unopened" },
  { id: "6", name: "portfolio-notes.pages", kilobytes: 812, state: "notCv" },
  { id: "7", name: "cv-with-photos.pdf", kind: "PDF", kilobytes: 14_336, state: "tooBig" },
  { id: "8", name: "cv-eleventh.docx", kind: "DOCX", kilobytes: 38, state: "tooMany" },
  { id: "9", name: ENGLISH_FILE, kind: "PDF", kilobytes: 184, state: "added" },
];

/** What the files call each CV and entry, which the review holds as their titles. */
const CALLED = {
  englishCv: "Frontend engineer and web designer",
  arabicCv: "مطوّرة واجهات ومصمّمة ويب",
  handoff: "Design handoff kit",
  moth: "Web designer",
  catalogue: "Book catalogue site",
  zines: "Zine archive",
  degree: "BA in Graphic Design",
} as const;

/**
 * What the agent found, as the main process sets it beside My profile: a CV for each file, the
 * phone the two files give differently, the job My profile holds with one new entry, and a new
 * job with its own lines and two entries.
 */
export const REVIEW: ImportReview = {
  cvs: [
    {
      file: ENGLISH_FILE,
      language: "en",
      name: "Design",
      title: CALLED.englishCv,
    },
    { file: ARABIC_FILE, language: "ar", name: "تصميم", title: CALLED.arabicCv },
  ],
  contact: [{ field: "phone", choices: ["+44 7700 900481", "+44 7700 900127"] }],
  groups: [
    {
      org: "Corvid Studio",
      role: "Frontend engineer",
      from: "2019",
      to: "2022",
      known: true,
      entries: [
        {
          id: "handoff",
          type: "project",
          title: CALLED.handoff,
          text: "Built the kit of Figma parts and React components the studio's designers and engineers shared.",
          skills: ["Figma", "React"],
          files: [ENGLISH_FILE, ARABIC_FILE],
        },
      ],
    },
    {
      org: "Pale Moth Press",
      role: "Web designer",
      from: "2018",
      to: "2019",
      known: false,
      entries: [
        {
          id: "moth",
          type: "role",
          title: CALLED.moth,
          text: "Ran the press's website and its online shop on my own.",
          skills: ["Shopify"],
          files: [ENGLISH_FILE],
        },
        {
          id: "catalogue",
          type: "project",
          title: CALLED.catalogue,
          text: "Designed and built the press's catalogue of 300 titles, with a page for each book.",
          skills: ["Print layout", "CSS"],
          files: [ENGLISH_FILE, ARABIC_FILE],
        },
        {
          id: "zines",
          type: "project",
          title: CALLED.zines,
          text: "Scanned and tagged twelve years of the press's zines for its readers.",
          skills: ["Archiving"],
          files: [ENGLISH_FILE],
        },
      ],
    },
    {
      org: "Northgate School of Art",
      role: "",
      from: null,
      to: null,
      known: false,
      entries: [
        {
          id: "degree",
          type: "education",
          title: CALLED.degree,
          text: "",
          skills: [],
          files: [ENGLISH_FILE, ARABIC_FILE],
        },
      ],
    },
  ],
  newSkills: ["Figma", "Shopify", "Print layout", "Archiving"],
  nameMissing: false,
};

/** The same review when no file and no profile gives Maya's name, so it asks for it. */
export const NO_NAME_REVIEW: ImportReview = { ...REVIEW, nameMissing: true };

/** The entry the preview opens for editing: one the two files share, with lines and skills. */
export const EDITED_ENTRY = "handoff";
