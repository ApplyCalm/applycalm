// What a job link sent from a phone starts: one application with the person's own agent, in the line
// while another works, and nothing for a phone the person removed. The store, the settings and Phone
// access are the real ones, and the agent is scripted. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { agentChoiceOf } from "@applycalm/core/agent-choices";
import { listApplications, statusOf } from "@applycalm/core/applications";
import { runsOf } from "@applycalm/core/runs";
import { waitingLine } from "@applycalm/core/waiting-line";
import { Schema } from "effect";
import { phoneAsker, Refused } from "../../src/main/asker.ts";
import type { NextTurns } from "../../src/main/job-next.ts";
import type { TurnScope } from "../../src/main/job-run.ts";
import { startJob } from "../../src/main/job-start.ts";
import { LinkSent, phoneStarts } from "../../src/main/phone-start.ts";
import type { Workspace } from "../../src/main/workspace.ts";
import { emptyServer } from "./job-run-setup.ts";
import type { Desk } from "./phone-desk.ts";
import { notes, started, type Started, withPhone } from "./phone-line-setup.ts";

const LIMIT = { timeout: 20_000 };
/** The link of the application that `started` begins with. */
const LINK = "https://orchard-lane.example/jobs/1";
const NEW = "https://larkspur-press.example/jobs/42?from=phone";

/** The starts of `phone` in the running app `app`. */
async function startsOn(
  { access, workspace }: Pick<Desk, "access" | "workspace">,
  { folder, jobs }: Started,
  phone: number,
  tools: TurnScope["tools"] = emptyServer,
) {
  const still = (await access.allowed(phone)) ?? assert.fail("The phone is allowed");
  const next: NextTurns = {
    workspace,
    folder,
    changed: () => undefined,
    playbooks: [],
    appLanguage: () => "en",
    // No tab is open here, so the turn has the tools of `started`'s own turns.
    runTurn: async (scope) => {
      assert.ok("link" in scope);
      await jobs.turnThenFit({ ...scope, tools });
      return false;
    },
    runIfIdle: async () => false,
  };
  const starts = phoneStarts({ workspace, start: (sent, as) => startJob(next, sent, as) });
  return (sent: string) => starts({ sent }, phoneAsker(still, phone));
}
const linksOf = async ({ workspace }: Desk) =>
  (await workspace(listApplications)).map(({ sourceUrl }) => sourceUrl);

void test("a link from a phone starts one application, whose agent works at once", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal, false);
    const start = await startsOn(desk, app, phone);
    const answer = await start(`  ${NEW} `);
    assert.ok(answer.kind === "started");
    const application = Number(answer.application);
    await app.began(application, 0);
    assert.deepEqual(new Set(await linksOf(desk)), new Set([LINK, NEW]));
    assert.equal(app.tasks(), 1);
    // It has no pick of its own, so each of its turns follows Settings.
    assert.equal(await desk.workspace(agentChoiceOf(application)), undefined);
  }),
);

void test("a link from a phone waits in the line as the phone's, behind the others", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const { access, workspace } = desk;
    const app = await started(desk, t.signal);
    const still = (await access.allowed(phone)) ?? assert.fail("The phone is allowed");
    // The app's own start, as none of these gets as far as its tab.
    const start = phoneStarts({ workspace, start: app.jobs.start });
    const atComputer = await app.jobs.start("https://larkspur-press.example/jobs/41");
    assert.ok(atComputer.kind === "started");
    const waits = (count: number) =>
      app.until(async () => (await workspace(waitingLine)).length === count);
    await waits(1);
    const answer = await start({ sent: NEW }, phoneAsker(still, phone));
    assert.ok(answer.kind === "started");
    const application = Number(answer.application);
    await waits(2);
    const line = await workspace(waitingLine);
    assert.deepEqual(
      line.map((one) => [one.application, one.phone]),
      [
        [atComputer.application, undefined],
        [application, { id: phone }],
      ],
    );
    assert.equal(app.jobs.working(app.first), true);
    for (const one of line) await app.line.remove(one.application);
    await app.release();
    await app.quiet();
  }),
);

void test("a link that has an application names it and starts nothing", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal, false);
    const start = await startsOn(desk, app, phone);
    assert.deepEqual(await start(LINK), { kind: "already", application: String(app.first) });
    assert.equal(await app.count(app.first), 0);
    // A second press comes before the first has its answer.
    const [one, two] = await Promise.all([start(NEW), start(NEW)]);
    assert.ok(one.kind === "started");
    assert.deepEqual(two, { kind: "already", application: one.application });
    assert.equal((await linksOf(desk)).length, 2);
    await app.began(Number(one.application), 0);
  }),
);

void test("words, a file's address and an empty paste start nothing from a phone", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal, false);
    const start = await startsOn(desk, app, phone);
    for (const sent of ["Shop manager at Orchard Lane", "file:///etc/hosts", "javascript:1", " "])
      assert.deepEqual(await start(sent), { kind: "notLink" }, sent);
    assert.deepEqual(await linksOf(desk), [LINK]);
  }),
);

void test("a phone sends a link and nothing else that a start takes", () => {
  const read = Schema.decodeUnknownSync(LinkSent);
  const more = { sent: NEW, to: { provider: "pi", model: "x" }, search: "1", ownSetup: true };
  assert.deepEqual(read(more), { sent: NEW });
  for (const wrong of [NEW, {}, { sent: "" }, { sent: `https://a.example/${"a".repeat(2000)}` }])
    assert.throws(() => read(wrong));
});

for (const [what, happens] of Object.entries({
  "it was removed": (desk: Desk, phone: number) => desk.access.remove(phone),
  "Phone access was off": async ({ access }: Desk) => {
    await access.turn(false);
    await access.turn(true);
  },
}))
  void test(`a link starts nothing for a phone once ${what}`, LIMIT, (t) =>
    withPhone(async (desk, phone) => {
      const app = await started(desk, t.signal, false);
      const start = await startsOn(desk, app, phone);
      await happens(desk, phone);
      await assert.rejects(start(NEW), Refused);
      assert.deepEqual(await linksOf(desk), [LINK]);
    }),
  );

void test("a phone removed as its link is looked up adds no application", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal, false);
    const removedMeanwhile: Workspace = async (effect) => {
      const found = await desk.workspace(effect);
      await desk.access.remove(phone);
      return found;
    };
    const start = await startsOn({ ...desk, workspace: removedMeanwhile }, app, phone);
    await assert.rejects(start(NEW), Refused);
    assert.deepEqual(await linksOf(desk), [LINK]);
  }),
);

void test("a phone removed as the tools of its turn go up gets no harness started", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal, false);
    const start = await startsOn(desk, app, phone, async () => {
      await desk.access.remove(phone);
      return emptyServer();
    });
    const answer = await start(NEW);
    assert.ok(answer.kind === "started");
    const application = Number(answer.application);
    const runs = () => desk.workspace(runsOf(application));
    await app.until(async () => (await runs()).some(({ state }) => state !== "working"));
    assert.equal(app.harnesses(), 0);
    const [run] = await runs();
    const ended = run?.events.find((event) => event.kind === "ended");
    assert.equal(ended?.reason, "byPerson");
  }),
);

void test("a phone removed while its first prompt is read gives the agent no task", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal, false);
    let ready = false;
    let removed = false;
    const workspace: Workspace = async (effect) => {
      const value = await desk.workspace(effect);
      if (ready && !removed) {
        removed = true;
        await desk.access.remove(phone);
      }
      return value;
    };
    const start = await startsOn({ ...desk, workspace }, app, phone, async () => {
      const server = await emptyServer();
      ready = true;
      return server;
    });
    const answer = await start(NEW);
    assert.ok(answer.kind === "started");
    const application = Number(answer.application);
    await app.began(application, 0);
    assert.equal(removed, true);
    assert.equal(app.tasks(), 0);
    const runs = await desk.workspace(runsOf(application));
    assert.equal(runs.length, 1);
    const ends = runs.flatMap((run) =>
      run.events.flatMap((event) => (event.kind === "ended" ? [event.reason] : [])),
    );
    assert.deepEqual(ends, ["byPerson"]);
    assert.equal(app.jobs.working(application), false);
  }),
);

void test("a phone's link that waits starts no turn once the phone is removed", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal);
    const start = await startsOn(desk, app, phone);
    const answer = await start(NEW);
    assert.ok(answer.kind === "started");
    const application = Number(answer.application);
    await app.until(async () => (await desk.workspace(waitingLine)).length === 1);
    await desk.access.remove(phone);
    await app.release();
    await app.quiet();
    assert.equal(await app.count(application), 0);
    assert.equal(await desk.workspace(statusOf(application)), "needs_you");
    assert.equal(await app.line.placeOf(application), "out");
    assert.equal(await notes(desk.workspace, application), 0);
  }),
);
