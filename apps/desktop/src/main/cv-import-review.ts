// Sets the agent's proposal beside My profile: which entries it holds already, which job each new
// entry joins, which contact facts the files give differently and which skills are new. The main
// process does this, not the agent (ARCHITECTURE §7, step 1).
import { languageAsCode } from "@applycalm/core/languages";
import type { StoredEntry, StoredProfile } from "@applycalm/core/profile";
import type { ImportProposal, ProposedEntry } from "@applycalm/harness-bridge/tools/import";
import {
  type ContactChoice,
  endsEarly,
  type ImportReview,
  type ReviewEntry,
  type ReviewGroup,
} from "@applycalm/core/import-review";
import { heldAs, type ImportJob, jobsOf, same } from "./cv-import-jobs.ts";
import { type GivenNotes, type GivenText, joinedBy } from "./cv-given.ts";

export const CONTACT_FIELDS: readonly ContactChoice["field"][] = [
  "fullName",
  "email",
  "phone",
  "location",
];

function contactChoices(proposal: ImportProposal, profile: StoredProfile | undefined) {
  return CONTACT_FIELDS.flatMap((field): ContactChoice[] => {
    const given = [profile?.[field], ...proposal.cvs.map((cv) => cv.contact[field])];
    const values = given.flatMap((value) => (value?.trim() ? [value.trim()] : []));
    const choices = values.filter(
      (value, at) => values.findIndex((v) => same(v) === same(value)) === at,
    );
    return choices.length > 1 ? [{ field, choices }] : [];
  });
}

/**
 * Each contact fact a page, answers or a phone's file give that My profile lacks or has otherwise. The
 * person sees every one, and an empty choice leaves out a fact a CV can do without.
 */
function contactGiven(proposal: ImportProposal, profile: StoredProfile | undefined) {
  return CONTACT_FIELDS.flatMap((field): ContactChoice[] => {
    const given = proposal.cvs[0]?.contact[field]?.trim() ?? "";
    const held = profile?.[field]?.trim() ?? "";
    if (given === "" || same(given) === same(held)) return [];
    if (held !== "") return [{ field, choices: [held, given] }];
    return [{ field, choices: field === "fullName" ? [given] : [given, ""] }];
  });
}

/** What a review that shows all it saves was made from, and what it says beside the proposal. */
export interface Given extends GivenNotes {
  /** The page or the answers of a CV built with the agent, or nothing for a file from a phone. */
  readonly source: GivenText | undefined;
}

/** A file from a phone. The words are the person's own, so the review says nothing of them. */
export const PHONE_FILE: Given = { source: undefined, unsaid: [], openEnds: {}, under: {} };

/** The end the files give `found` where it is before the start, so that one of the two is wrong. */
const earlyEnd = ({ startDate, endDate }: ProposedEntry): string | undefined =>
  endDate !== null && endsEarly({ from: startDate }, endDate) ? endDate : undefined;

function reviewEntry(found: ProposedEntry, given: Given | undefined): ReviewEntry {
  const askedEnd = given?.source === undefined ? earlyEnd(found) : given.openEnds[found.id];
  // The review of the computer's own files shows an entry's dates only where it asks about its end.
  const dated = given !== undefined || askedEnd !== undefined;
  return {
    id: found.id,
    type: found.type,
    title: found.title,
    // One line for each bullet, as My profile holds an entry's text.
    text: found.bullets.join("\n"),
    skills: found.skills,
    files: found.files,
    ...(dated && { from: found.startDate, to: found.endDate }),
    ...(askedEnd !== undefined && { askedEnd }),
  };
}

/**
 * A new job's own bullets and skills, as an entry the person can untick. A review that shows all it
 * saves has one for every new job, so none is saved unasked. A job of the computer's own files has one
 * also for its end alone.
 */
function detailsOf({ role, held }: ImportJob, given: Given | undefined) {
  if (role === undefined || held !== undefined) return [];
  const says = role.bullets.length > 0 || role.skills.length > 0;
  return says || given !== undefined || earlyEnd(role) !== undefined
    ? [reviewEntry(role, given)]
    : [];
}

/** One heading for each job the save writes, or that the files' new entries join. */
function groupsOf(
  entries: readonly ProposedEntry[],
  stored: readonly StoredEntry[],
  given: Given | undefined,
): ReviewGroup[] {
  return jobsOf(entries, stored, given?.under).flatMap((job): ReviewGroup[] => {
    const added = job.role !== undefined && job.held === undefined;
    if (!added && job.entries.length === 0) return [];
    // A job My profile holds shows as it holds it, since Save adds the entries to that one.
    const shown = job.held ?? job.role;
    return [
      {
        org: job.org,
        role: shown?.title ?? "",
        from: shown?.startDate ?? null,
        to: shown?.endDate ?? null,
        known: job.held !== undefined,
        ...(job.held?.useInCvs === false ? { keptOut: true } : {}),
        entries: [
          ...detailsOf(job, given),
          ...job.entries.map((found) => reviewEntry(found, given)),
        ],
      },
    ];
  });
}

function newSkills(groups: readonly ReviewGroup[], stored: readonly StoredEntry[]): string[] {
  const held = new Set(stored.flatMap((found) => found.skills.map(same)));
  const found = groups.flatMap((group) => group.entries.flatMap((entry) => entry.skills));
  return found.filter(
    (skill, at) => !held.has(same(skill)) && found.findIndex((s) => same(s) === same(skill)) === at,
  );
}

/** The CVs as the review names them. Answers about a saved CV make no other. */
const cvsOf = ({ cvs }: ImportProposal, given: Given | undefined): ImportReview["cvs"] =>
  joinedBy(given?.source) !== undefined
    ? []
    : cvs.map(({ file, language, name, title, summary }) => ({
        file,
        language: languageAsCode(language),
        name,
        title,
        ...(given === undefined || summary === "" ? {} : { summary }),
      }));

/** The links of the file that My profile lacks, and what it holds already that the new CV shows. */
function wholeOf(
  { cvs, entries }: ImportProposal,
  profile: StoredProfile | undefined,
  stored: readonly StoredEntry[],
): NonNullable<ImportReview["whole"]> {
  const before = new Set((profile?.links ?? []).map(same));
  const found = cvs.flatMap((cv) => cv.contact.links.map((link) => link.trim()));
  const links = found.filter((link, at) => {
    const isFirst = found.findIndex((one) => same(one) === same(link)) === at;
    return link !== "" && isFirst && !before.has(same(link));
  });
  const shown = new Set(cvs.flatMap(({ entryIds }) => entryIds));
  const rows = entries.flatMap((one) => (shown.has(one.id) ? (heldAs(one, stored) ?? []) : []));
  const held = [...new Set(rows)].filter(({ useInCvs }) => useInCvs);
  return { links, held: held.map(({ org, title }) => ({ org, title })) };
}

/** What the page shows of `proposal`, against the profile and entries My profile holds. */
export function reviewOf(
  proposal: ImportProposal,
  profile: StoredProfile | undefined,
  stored: readonly StoredEntry[],
  given?: Given,
): ImportReview {
  const groups = groupsOf(proposal.entries, stored, given);
  return {
    cvs: cvsOf(proposal, given),
    contact:
      given === undefined ? contactChoices(proposal, profile) : contactGiven(proposal, profile),
    groups,
    newSkills: newSkills(groups, stored),
    nameMissing: ![profile?.fullName, ...proposal.cvs.map((cv) => cv.contact.fullName)].some(
      (name) => name?.trim(),
    ),
    ...(given?.source === undefined ? {} : { unsaid: given.unsaid }),
    ...(given === undefined || given.source !== undefined
      ? {}
      : { whole: wholeOf(proposal, profile, stored) }),
  };
}
