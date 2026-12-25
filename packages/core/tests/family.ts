// What the tests of forks share: an application whose tailored CV is approved, and forks of it.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { addCv } from "../src/cvs.ts";
import { chooseCv, proposeCv } from "../src/fit.ts";
import { forkApplication } from "../src/forks.ts";
import { familyOf, noticeOf } from "../src/fork-hold.ts";
import { addEntry } from "../src/profile.ts";
import type { KeptPatch } from "../src/run-events.ts";
import { endRun, type RouteProposal, runsOf, startRun } from "../src/runs.ts";
import { approveTailoring, keepTailoring } from "../src/tailor.ts";
import { approved, atTime, BOARD, HOST, inStore, MINUTE, NOW, ON_SITE } from "./filling.ts";
import { answerCard } from "./site-card.ts";
import { ROLE } from "./fit-job.ts";

export { approved, atTime, BOARD, HOST, inStore, MINUTE, NOW, ON_SITE };

export const CHANGES: readonly KeptPatch[] = [
  { kind: "replace_summary", text: "Draws maps couriers read on their phones.", cites: [1] },
  { kind: "add_bullet", entry: 1, before: 0, text: "Cut the map's load time by half", cites: [1] },
];

/** An application whose CV has two changes, of which its person kept the second, and no turn at work. */
export async function tailored(folder: string, route: RouteProposal = ON_SITE): Promise<number> {
  const id = await approved(folder, route);
  await endAll(folder, id);
  await atTime(folder, NOW, proposeAgain(id));
  return id;
}

/** Ends every run of `application` that is still at work. */
export async function endAll(folder: string, application: number): Promise<void> {
  for (const run of await inStore(folder, runsOf(application)))
    if (run.state === "working") await atTime(folder, NOW, endRun(run.id, "ended"));
}

/** Puts CHANGES in place of the empty tailoring `approved` keeps, with the second one kept. */
const proposeAgain = (application: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const last = (yield* runsOf(application)).at(-1);
    if (last === undefined) return yield* Effect.die(new Error("No run to change."));
    const events = last.events.filter(({ kind }) => !kind.startsWith("tailor"));
    yield* sql`UPDATE agent_runs SET events_json = ${JSON.stringify(events)} WHERE id = ${last.id}`;
    yield* keepTailoring(last.id, CHANGES);
    return yield* approveTailoring(application, [1], "resume.pdf");
  });

export const fork = (folder: string, id: number) =>
  atTime(folder, NOW + MINUTE, forkApplication(folder, id));

/** The person's yes to the site card of `application`. */
export const yes = (folder: string, application: number) =>
  atTime(folder, NOW + MINUTE, answerCard(application, { domain: HOST, confirmed: true }));

/** The person approves the CV that waits in `application`, with each of `kept`. */
export const approve = (folder: string, application: number, kept: readonly number[]) =>
  atTime(folder, NOW + MINUTE, approveTailoring(application, kept, "resume.pdf"));

/** A fork whose site and CV its person said yes to, which waits to be asked for the form. */
export async function readyFork(folder: string, id: number): Promise<number> {
  const made = await fork(folder, id);
  await yes(folder, made);
  await approve(folder, made, [0]);
  return made;
}

/** The key of the notice `application` shows while no turn of it works. */
export const holdKey = async (folder: string, application: number) =>
  noticeOf(
    await inStore(folder, familyOf(application)),
    application,
    await inStore(folder, runsOf(application)),
    false,
  )?.key ?? "none";

/** The kinds of the events of `application`, the first first. */
export const kinds = async (folder: string, application: number) =>
  (await inStore(folder, runsOf(application))).flatMap((run) => run.events.map(({ kind }) => kind));

/** Adds another CV to the profile, and answers its number. */
export const anotherCv = (folder: string) =>
  atTime(
    folder,
    NOW,
    Effect.flatMap(addEntry({ ...ROLE, org: "Corvid Studio" }), (entry) =>
      addCv({
        name: "Studio",
        language: "en",
        title: "Web engineer",
        summary: "Web engineer for studios.",
        entryIds: [entry],
        template: "clean-classic",
      }),
    ),
  );

export { chooseCv, proposeCv, startRun };
