// Made-up: the CVs page's data from Maya's CVs, as a preview page draws it. "cv/empty" has no CV,
// and "cv/unused" opens a CV no application has used yet, as its row's own address does.
import type { TFunction } from "i18next";
import type { PrintableCv, PrintableEntry } from "@applycalm/resume-engine/print";
import type { CvToEdit } from "../../../shared/cvs.ts";
import type { CvItem, CvsView, OpenCv } from "../../cvs/view.ts";
import type { Cv } from "../model.ts";
import { CVS, PRINTED_NAME } from "./cvs.ts";
import { findEntry, PROFILE } from "./profile.ts";
import { EMAIL, PHONE } from "./time.ts";

type MadeUpCv = Omit<Cv, "lastUsed">;

const UNUSED: MadeUpCv = {
  id: "support",
  name: "Support tools",
  language: "en",
  headline: "Frontend engineer, support tools",
  summary: "Frontend engineer who builds the screens support teams use all day.",
  sections: [
    {
      heading: "Corvid Studio · Frontend engineer · 2019 to 2022",
      lines: [
        { entry: "clinic-booking", text: "Built the booking flow for a chain of dental clinics." },
        { entry: "storefront", text: "Maintained the jQuery storefront for a furniture retailer." },
      ],
    },
  ],
};

const isUnused = (id: string | undefined): boolean => id === "unused" || id === UNUSED.id;

const BY_LAST_USE = CVS.toSorted((a, b) => b.lastUsed.getTime() - a.lastUsed.getTime());

function entryOf(id: string) {
  const found = findEntry(id);
  if (found === undefined) throw new Error(`The profile has no entry "${id}"`);
  return found;
}

/** A job as the template prints it, from a heading that reads "Company · Role · years". */
function jobOf(section: MadeUpCv["sections"][number]): PrintableEntry {
  const [org = "", title = "", dates = ""] = section.heading.split(" · ");
  return { title, org, dates, bullets: section.lines.map((line) => line.text) };
}

function printableOf(cv: MadeUpCv, t: TFunction): PrintableCv {
  const lines = cv.sections.flatMap((section) => section.lines);
  return {
    template: "clean-classic",
    language: cv.language,
    direction: cv.language === "ar" ? "rtl" : "ltr",
    name: PRINTED_NAME[cv.language],
    title: cv.headline,
    contact: [EMAIL, PHONE],
    summary: cv.summary,
    skillsHeading: t("cvSheet.skills"),
    skills: [...new Set(lines.flatMap((line) => entryOf(line.entry).entry.skills))],
    sections: [{ heading: t("cvSheet.experience"), entries: cv.sections.map(jobOf) }],
  };
}

/** The files Maya added two of the CVs from, one sent as it is and one since the CV was edited. */
const ORIGINALS: Readonly<Record<string, OpenCv["original"]>> = {
  frontend: { name: "Maya Haddad frontend CV.pdf", hasText: true, goes: true },
  payments: { name: "maya-haddad-payments-2026.docx", hasText: true, goes: false },
};

const itemOf = (cv: MadeUpCv, lastUsed: Date | undefined): CvItem => ({
  id: cv.id,
  name: cv.name,
  language: cv.language,
  title: cv.headline,
  lastUsed,
});

function openOf(cv: MadeUpCv, lastUsed: Date | undefined, t: TFunction): OpenCv {
  const entries = cv.sections.flatMap((section) =>
    section.lines.map((line) => {
      const { job, entry } = entryOf(line.entry);
      return { id: entry.id, name: entry.name, org: job.company };
    }),
  );
  const original = ORIGINALS[cv.id] ?? null;
  return { ...itemOf(cv, lastUsed), entries, printable: printableOf(cv, t), original };
}

/** The CV with this id as its form opens it, or undefined when the preview has none. */
export function previewCvToEdit(
  id: string | undefined,
  wordsIn: (language: Cv["language"]) => TFunction,
): CvToEdit | undefined {
  const cv = isUnused(id) ? UNUSED : CVS.find((found) => found.id === id);
  if (cv === undefined) return undefined;
  return {
    id: cv.id,
    name: cv.name,
    language: cv.language,
    title: cv.headline,
    summary: cv.summary,
    entries: cv.sections.flatMap((section) => section.lines.map((line) => line.entry)),
    skillOrder: [],
    template: "clean-classic",
    mark: "0".repeat(64),
    printable: printableOf(cv, wordsIn(cv.language)),
    choices: PROFILE.jobs.flatMap((job) =>
      job.entries
        .filter((entry) => entry.useInCvs)
        .map(({ id: entry, name, skills }) => ({ id: entry, name, org: job.company, skills })),
    ),
  };
}

/** The page a preview address names: no CV, a CV not used yet, or the CV it names or used last. */
export function previewCvsView(
  id: string | undefined,
  wordsIn: (language: Cv["language"]) => TFunction,
): CvsView {
  if (id === "empty") return { cvs: [], open: undefined };
  const used = BY_LAST_USE.map((cv) => itemOf(cv, cv.lastUsed));
  if (isUnused(id))
    return {
      cvs: [...used, itemOf(UNUSED, undefined)],
      open: openOf(UNUSED, undefined, wordsIn("en")),
    };
  const open = BY_LAST_USE.find((cv) => cv.id === id) ?? BY_LAST_USE[0];
  if (open === undefined) throw new Error("The preview has no CV");
  return { cvs: used, open: openOf(open, open.lastUsed, wordsIn(open.language)) };
}
