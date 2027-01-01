// Another application for the same job that is sent between a look at the notice and what it holds
// back: a Send it whose note is being written, and a turn that waits for another to give way. Also
// the email of a CV approved after another one's. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { statusOf } from "@applycalm/core/applications";
import { type DueTurn, dueTurn } from "@applycalm/core/fit";
import { forkApplication } from "@applycalm/core/forks";
import { noteHeld, noteLetGo } from "@applycalm/core/held-forms";
import { keepEmailDraft } from "@applycalm/core/pack";
import { append, endRun, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import { approveTailoring, tailoringOf } from "@applycalm/core/tailor";
import { moveApplication } from "@applycalm/core/tracking";
import { fakeHarness } from "@applycalm/harness-bridge/fake-harness";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import { emailTurnScope } from "../../src/main/job-pack.ts";
import { jobRuns } from "../../src/main/job-run.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { approvedFill, LINK, ORCHARD } from "./approved-fill.ts";
import { atWork, form, lines, SITE } from "./held-setup.ts";
import { emptyServer, inWorkspace, setup, words } from "./job-run-setup.ts";

/** Keeps `second` as a copy of `first`, whose form its person asked for. */
const copyOf = (first: number, second: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    for (const [id, from] of [
      [first, null],
      [second, first],
    ])
      yield* sql`
        INSERT INTO forks (application_id, family, came_from, form_asked, known_sent_json)
        VALUES (${id}, ${first}, ${from}, 1, '{}')
      `;
  });

void test("Send it sends nothing once another application for the job was sent as its note is written", async () => {
  const { workspace, application, held, during, told, untilTold, notes } = await lines((id) => id);
  const other = await atWork(workspace, "Kestrel Maps");
  await workspace(copyOf(application, other));
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  const sent = Promise.withResolvers<unknown>();
  // The first look at the notice is over as the note's write starts.
  during.write = () => sent.resolve(workspace(moveApplication(other, "applied")));
  assert.equal(await held.send(application, "4f0c"), false);
  await sent.promise;
  assert.deepEqual(await notes(), [{ kind: "held", form: "4f0c", site: SITE }]);
  // The page reads the application again, whose notice says why, and the form stays held.
  assert.equal(told.at(-1), application);
  assert.deepEqual(held.open(application), ["4f0c"]);
});

void test("a form on its way in one application stops Send it in the other", async () => {
  const { workspace, application, held, untilTold, notes } = await lines((id) => id);
  const other = await atWork(workspace, "Kestrel Maps");
  await workspace(copyOf(application, other));
  held.watch.held(form("4f0c"), undefined);
  await untilTold(1);
  await workspace(noteHeld(other, { form: "7a1b", site: SITE }));
  await workspace(noteLetGo(other, "7a1b"));
  assert.equal(await held.send(application, "4f0c"), false);
  assert.deepEqual(await notes(), [{ kind: "held", form: "4f0c", site: SITE }]);
});

const EMAIL = { kind: "email", evidence: "The posting gives an address." } as const;
const BOARD = { kind: "board_only", evidence: "Only a job board lists it." } as const;
const ROUTES = { fill: undefined, email: EMAIL, pack: BOARD } as const;

/** An application whose next turn is `due`, and a copy of it. */
async function pairFor(workspace: Workspace, folder: string, due: keyof typeof ROUTES) {
  const first = await approvedFill(workspace, folder, [ORCHARD]);
  const copy = await workspace(forkApplication(folder, first));
  const route = ROUTES[due];
  if (route !== undefined) {
    const run = await workspace(startRun(first, "codex"));
    await workspace(proposeRoute(run, route));
    await workspace(endRun(run, "ended"));
  }
  assert.equal(await workspace(dueTurn(first)), due);
  return { first, copy };
}

/** `workspace`, which sends `copy` right after the last look at which turn is due said `due`. */
const sentAfter = (workspace: Workspace, copy: number, due: DueTurn): Workspace => {
  let looks = 0;
  return async (effect) => {
    const answer = await workspace(effect);
    // Go on looks once for a search or a job turn, and once for the turn it starts.
    if (answer === due && (looks += 1) === 2) await workspace(moveApplication(copy, "applied"));
    return answer;
  };
};

for (const due of ["fill", "email", "pack"] as const)
  void test(`a ${due} turn starts nothing once another application for the job was sent as it was asked for`, () =>
    inWorkspace(async (workspace, folder) => {
      const { first, copy } = await pairFor(workspace, folder, due);
      const { options } = await setup(workspace, folder, () => assert.fail("No turn may start"));
      const told: number[] = [];
      const jobs = jobRuns({
        ...options,
        workspace: sentAfter(workspace, copy, due),
        changed: (id) => told.push(id),
      });
      const before = (await workspace(runsOf(first))).length;
      await jobs.goOn(first, LINK);
      assert.equal(await workspace(statusOf(copy)), "applied");
      assert.equal((await workspace(runsOf(first))).length, before);
      assert.equal(await workspace(statusOf(first)), "needs_you");
      assert.equal(told.at(-1), first);
    }));

void test("a turn starts nothing once another application for the job was sent as the one at work gave way", () =>
  inWorkspace(async (workspace, folder) => {
    const { first, copy } = await pairFor(workspace, folder, "pack");
    const over = Promise.withResolvers<void>();
    const working = Promise.withResolvers<void>();
    const { options, application } = await setup(workspace, folder, () =>
      fakeHarness([], {
        released: async (signal) => {
          working.resolve();
          signal.addEventListener("abort", () => {
            void workspace(moveApplication(copy, "applied")).then(() => over.resolve());
          });
          await over.promise;
        },
      }),
    );
    const jobs = jobRuns({ ...options, changed: () => undefined });
    const turn = { application, link: LINK, turn: words(LINK), tools: emptyServer };
    const going = jobs.turnThenFit(turn);
    await working.promise;
    const before = (await workspace(runsOf(first))).length;
    await jobs.goOn(first, LINK);
    await going;
    assert.equal(await workspace(statusOf(copy)), "applied");
    assert.equal((await workspace(runsOf(first))).length, before);
    assert.equal(await workspace(statusOf(first)), "needs_you");
  }));

void test("the email for the next CV is written anew, with no word of the draft for the one before", () =>
  inWorkspace(async (workspace, folder) => {
    const { first } = await pairFor(workspace, folder, "email");
    const run = await workspace(startRun(first, "codex"));
    const draft = { to: "jobs@kestrelmaps.example", subject: "Application", body: "Sample one." };
    await workspace(keepEmailDraft(folder, run, draft));
    const { cv } = await workspace(tailoringOf(first));
    const at = new Date().toISOString();
    await workspace(
      append(run, [
        { kind: "cvChoice", cv, at },
        { kind: "tailor", cv, patches: [], at },
      ]),
    );
    await workspace(endRun(run, "ended"));
    await workspace(approveTailoring(first, [], "resume-2.pdf"));
    const { options } = await setup(workspace, folder, () => assert.fail("No turn may start"));
    const next = {
      ...options,
      changed: () => undefined,
      runTurn: () => assert.fail("No turn may start"),
      runIfIdle: () => assert.fail("No turn may start"),
    };
    const { turn } = await emailTurnScope(next, first, LINK);
    assert.ok(typeof turn === "function");
    const told = JSON.stringify(await turn(new AbortController().signal));
    assert.match(told, /resume-2\.pdf/);
    assert.doesNotMatch(told, /Sample one/);
  }));
