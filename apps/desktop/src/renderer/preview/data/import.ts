// Made-up data for the CV import pages (AGENTS.md, rule 8): Maya adds an older design CV, in English
// and in Arabic, and a scan that holds only pictures of text.

/** Where a file is: read, being sorted, or a file that cannot be used, and why. */
export type ReadState =
  | "read"
  | "sorting"
  | "pictures"
  | "unopened"
  | "notCv"
  | "tooBig"
  | "tooMany";

export interface ImportFile {
  readonly name: string;
  /** Left out for a file that is neither. */
  readonly kind?: "PDF" | "DOCX";
  readonly kilobytes: number;
  readonly state: ReadState;
}

const ENGLISH_FILE = "maya-haddad-design.pdf";
const ARABIC_FILE = "مايا-حداد-تصميم.docx";

export const FILES: readonly ImportFile[] = [
  { name: ENGLISH_FILE, kind: "PDF", kilobytes: 184, state: "read" },
  { name: ARABIC_FILE, kind: "DOCX", kilobytes: 41, state: "sorting" },
  { name: "cv-scan-2017.pdf", kind: "PDF", kilobytes: 2256, state: "pictures" },
];

/** Each way a file can fail, beside one that was read, for the page of those states. */
export const PROBLEM_FILES: readonly ImportFile[] = [
  { name: ENGLISH_FILE, kind: "PDF", kilobytes: 184, state: "read" },
  { name: "cv-2019-old.pdf", kind: "PDF", kilobytes: 96, state: "unopened" },
  { name: "portfolio-notes.pages", kilobytes: 812, state: "notCv" },
  { name: "cv-with-photos.pdf", kind: "PDF", kilobytes: 14_336, state: "tooBig" },
  { name: "cv-eleventh.docx", kind: "DOCX", kilobytes: 38, state: "tooMany" },
];

/** A CV the import keeps, one for each file it read. */
export interface FoundCv {
  readonly file: string;
  readonly name: string;
  readonly language: "en" | "ar";
  readonly headline: string;
}

export const FOUND_CVS: readonly FoundCv[] = [
  {
    file: ENGLISH_FILE,
    name: "Design",
    language: "en",
    headline: "Frontend engineer and web designer",
  },
  { file: ARABIC_FILE, name: "تصميم", language: "ar", headline: "مطوّرة واجهات ومصمّمة ويب" },
];

/** A fact the two files give differently, which the person chooses. */
export const PHONES: readonly string[] = ["+44 7700 900481", "+44 7700 900127"];

export interface FoundEntry {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  readonly skills: readonly string[];
  /** The files it was found in: two when the agent merged one entry the two files share. */
  readonly files: readonly string[];
}

export interface FoundJob {
  readonly company: string;
  readonly role: string;
  readonly from: number;
  readonly to: number;
  /** Whether My profile already has the job, so its new entries join it. */
  readonly known: boolean;
  readonly entries: readonly FoundEntry[];
}

export const FOUND_JOBS: readonly FoundJob[] = [
  {
    company: "Corvid Studio",
    role: "Frontend engineer",
    from: 2019,
    to: 2022,
    known: true,
    entries: [
      {
        id: "handoff",
        name: "Design handoff kit",
        text: "Built the kit of Figma parts and React components the studio's designers and engineers shared.",
        skills: ["Figma", "React"],
        files: [ENGLISH_FILE, ARABIC_FILE],
      },
    ],
  },
  {
    company: "Pale Moth Press",
    role: "Web designer",
    from: 2018,
    to: 2019,
    known: false,
    entries: [
      {
        id: "catalogue",
        name: "Book catalogue site",
        text: "Designed and built the press's catalogue of 300 titles, with a page for each book.",
        skills: ["Print layout", "CSS"],
        files: [ENGLISH_FILE, ARABIC_FILE],
      },
      {
        id: "zines",
        name: "Zine archive",
        text: "Scanned and tagged twelve years of the press's zines for its readers.",
        skills: ["Archiving"],
        files: [ENGLISH_FILE],
      },
    ],
  },
];

export const FOUND_SKILLS: readonly string[] = ["Figma", "Print layout", "Archiving"];
