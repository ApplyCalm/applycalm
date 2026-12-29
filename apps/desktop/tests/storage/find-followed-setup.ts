// Two followed employers with new jobs, for the tests of their list in Find jobs. Real SQLite and the
// scripted harness. Made-up data only (AGENTS.md, rule 8).
import {
  followEmployer,
  type FoundJob,
  keepJobs,
  listEmployers,
} from "@applycalm/core/followed-employers";
import { addEntry } from "@applycalm/core/profile";
import { followedJobs } from "../../src/main/followed-jobs.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { CODEX, ENTRY, flowOn, type Given, HERE } from "./find-flow-setup.ts";

const KESTREL = {
  system: "lever",
  board: "kestrel-maps",
  name: "Kestrel Maps",
  words: "",
} as const;
const ORCHARD = {
  system: "greenhouse",
  board: "orchardlane",
  name: "Orchard Lane",
  words: "",
} as const;
const EDITOR: FoundJob = {
  job: "k-1",
  title: "Map Editor",
  place: "Berlin",
  words: "Pays EUR 60,000. You need German.",
};
const TESTER: FoundJob = { job: "k-2", title: "Map Tester", place: "Leeds" };
const PLANNER: FoundJob = { job: "4001", title: "Garden Planner", place: "York" };
export const KESTREL_AT = "https://jobs.lever.co/kestrel-maps";

/** Follows both employers, whose lists held nothing before those jobs. */
async function followsBoth(workspace: Workspace) {
  const ids: string[] = [];
  for (const [employer, jobs] of [
    [KESTREL, [EDITOR, TESTER]],
    [ORCHARD, [PLANNER]],
  ] as const) {
    const { id } = await workspace(followEmployer(employer));
    await workspace(keepJobs(id, []));
    await workspace(keepJobs(id, jobs));
    ids.push(String(id));
  }
  return ids;
}
const { agreed: _site, ...PRESS } = HERE;
export const asks = (employers: readonly string[], more: { readonly search?: string } = {}) => ({
  ...PRESS,
  agreed: null,
  ...more,
  followed: { employers, to: CODEX, name: "New jobs of employers you follow" },
});
export const row = (link: number, title: string, more: object = {}) => ({
  link,
  title,
  company: "",
  place: "",
  pay: "",
  wishes: [{ holds: "unknown", quote: "" }],
  facts: [],
  ...more,
});
export const lists = (jobs: readonly object[], questions: readonly string[] = []) => ({
  name: "ac_jobs_listed",
  arguments: { jobs, questions, total: null, unlinked: 0 },
});
export const german = { label: "German", kind: "must", quote: "You need German" };

export async function following(given: Given = {}) {
  const on = await flowOn(given);
  await on.workspace(addEntry(ENTRY));
  const employers = await followsBoth(on.workspace);
  const jobs = followedJobs(on.workspace);
  const shown = async () =>
    (await on.workspace(listEmployers)).flatMap((each) => each.jobs.map(({ title }) => title));
  const waits = async () => {
    const waiting = await jobs.waiting(await on.workspace(listEmployers));
    return [...waiting.values()].reduce((sum, n) => sum + n, 0);
  };
  return { ...on, employers, jobs, shown, waits };
}
