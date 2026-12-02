// Sets the agent's proposal beside My profile: which entries it holds already, which job each new
// entry joins, which contact facts the files give differently and which skills are new. The main
// process does this, not the agent (ARCHITECTURE §7, step 1).
import type { StoredEntry, StoredProfile } from "@applycalm/core/profile";
import type { ImportProposal, ProposedEntry } from "@applycalm/harness-bridge/tools/import";
import type { ContactChoice, ImportReview, ReviewGroup } from "../shared/import-review.ts";

/** Two names that differ only in case or spacing are one name. */
const same = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();
const keyOf = (found: { type: string; org: string; title: string }) =>
  `${found.type}\n${same(found.org)}\n${same(found.title)}`;

const CONTACT_FIELDS: readonly ContactChoice["field"][] = [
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

const reviewEntry = (found: ProposedEntry) => ({
  id: found.id,
  type: found.type,
  title: found.title,
  text: found.bullets.join(" "),
  skills: found.skills,
  files: found.files,
});

/** One group for each organisation, in the order the files name them, with its new entries. */
function groupsOf(
  entries: readonly ProposedEntry[],
  stored: readonly StoredEntry[],
): ReviewGroup[] {
  const held = new Set(stored.map(keyOf));
  // Each organisation keeps the spelling the files first give it.
  const orgs = new Map<string, string>();
  for (const found of entries) if (!orgs.has(same(found.org))) orgs.set(same(found.org), found.org);
  return [...orgs].flatMap(([org, name]): ReviewGroup[] => {
    const here = entries.filter((found) => same(found.org) === org);
    const role = here.find((found) => found.type === "role");
    const kept = here.filter((found) => found.type !== "role" && !held.has(keyOf(found)));
    const known = role !== undefined && held.has(keyOf(role));
    if (kept.length === 0 && (role === undefined || known)) return [];
    return [
      {
        org: name.trim(),
        role: role?.title ?? "",
        from: role?.startDate ?? null,
        to: role?.endDate ?? null,
        known,
        entries: kept.map(reviewEntry),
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

/** What the page shows of `proposal`, against the profile and entries My profile holds. */
export function reviewOf(
  proposal: ImportProposal,
  profile: StoredProfile | undefined,
  stored: readonly StoredEntry[],
): ImportReview {
  const groups = groupsOf(proposal.entries, stored);
  return {
    cvs: proposal.cvs.map(({ file, language, name, title }) => ({ file, language, name, title })),
    contact: contactChoices(proposal, profile),
    groups,
    newSkills: newSkills(groups, stored),
  };
}
