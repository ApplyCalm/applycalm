// Sets the agent's proposal beside My profile: which entries it holds already, which job each new
// entry joins, which contact facts the files give differently and which skills are new. The main
// process does this, not the agent (ARCHITECTURE §7, step 1).
import type { StoredEntry, StoredProfile } from "@applycalm/core/profile";
import type { ImportProposal, ProposedEntry } from "@applycalm/harness-bridge/tools/import";
import type { ContactChoice, ImportReview, ReviewGroup } from "../shared/import-review.ts";
import { type ImportJob, jobsOf, same } from "./cv-import-jobs.ts";
import { type GivenText, joinedBy } from "./cv-given.ts";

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
 * Each contact fact a page or answers give that My profile lacks or has otherwise. The person sees
 * every one, and an empty choice leaves out a fact a CV can do without.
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

/** What a CV built with the agent was made from, and what of it that did not say. */
export interface Given {
  readonly source: GivenText;
  readonly unsaid: readonly string[];
}

const reviewEntry = (found: ProposedEntry) => ({
  id: found.id,
  type: found.type,
  title: found.title,
  // One line for each bullet, as My profile holds an entry's text.
  text: found.bullets.join("\n"),
  skills: found.skills,
  files: found.files,
});

/** A new job's own bullets and skills, as an entry the person can untick. */
function detailsOf({ role, held }: ImportJob) {
  if (role === undefined || held !== undefined) return [];
  return role.bullets.length > 0 || role.skills.length > 0 ? [reviewEntry(role)] : [];
}

/** One heading for each job the save writes, or that the files' new entries join. */
function groupsOf(
  entries: readonly ProposedEntry[],
  stored: readonly StoredEntry[],
): ReviewGroup[] {
  return jobsOf(entries, stored).flatMap((job): ReviewGroup[] => {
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
        entries: [...detailsOf(job), ...job.entries.map(reviewEntry)],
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
        language,
        name,
        title,
        ...(given === undefined || summary === "" ? {} : { summary }),
      }));

/** What the page shows of `proposal`, against the profile and entries My profile holds. */
export function reviewOf(
  proposal: ImportProposal,
  profile: StoredProfile | undefined,
  stored: readonly StoredEntry[],
  given?: Given,
): ImportReview {
  const groups = groupsOf(proposal.entries, stored);
  return {
    cvs: cvsOf(proposal, given),
    contact:
      given === undefined ? contactChoices(proposal, profile) : contactGiven(proposal, profile),
    groups,
    newSkills: newSkills(groups, stored),
    nameMissing: ![profile?.fullName, ...proposal.cvs.map((cv) => cv.contact.fullName)].some(
      (name) => name?.trim(),
    ),
    ...(given === undefined ? {} : { unsaid: given.unsaid }),
  };
}
