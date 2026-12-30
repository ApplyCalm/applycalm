// What a phone hears of a step between two turns that nothing starts: whose it is, and that it is
// asked anew once the person put its application aside or took it back. Made-up data only (AGENTS.md,
// rule 8).
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { noteClosedPages } from "@applycalm/core/closed-pages";
import { handOff } from "@applycalm/core/fill";
import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { setSettled } from "@applycalm/core/settle";
import { setSnoozed } from "@applycalm/core/threads";
import { LOOK_MS } from "../../src/main/phone-access.ts";
import { phoneJob } from "../../src/main/phone-job.ts";
import { waitsNow } from "../../src/main/waits-now.ts";
import type { ScriptedPhone } from "../scripted-phone.ts";
import { approvedFill, ORCHARD } from "./approved-fill.ts";
import { inWorkspace } from "./job-run-setup.ts";
import { type Desk, paired, withPhones } from "./phone-desk.ts";
import { NO_TAB, phoneViewOf, viewOf } from "./phone-view.ts";

const named = (application: number) => ({
  application: String(application),
  company: "Orchard Lane",
  role: "Support Engineer",
});

const changed = (application: number) => ({
  type: "jobChanged",
  application: String(application),
});

/** An application whose last turn ended with its form still to fill, and that turn. */
async function stopsShort({ workspace, data }: Desk) {
  const application = await approvedFill(workspace, data, [ORCHARD]);
  const last = (await workspace(runsOf(application))).at(-1);
  assert.ok(last);
  await workspace(endRun(last.id, "ended"));
  return { application, last: String(last.id) };
}

/** The next list `phone` hears. */
async function hearsList(phone: ScriptedPhone): Promise<NeedsYou> {
  for (;;) {
    const heard = await phone.next();
    assert.notEqual(heard.type, "closed");
    if (heard.type === "needsYou") return heard;
  }
}

/** What the next list `phone` hears at the computer's next word says of its one application. */
async function saysAgain(phone: ScriptedPhone): Promise<string> {
  mock.timers.tick(LOOK_MS);
  const heard = await hearsList(phone);
  return heard.waiting[0]?.kind ?? (heard.atWork === undefined ? "aside" : "atWork");
}

void test("a form whose tab the person took needs them in the page, and not the agent's next step", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { application, last } = await stopsShort(desk);
    desk.turns.page.set(application, "taken");
    desk.access.jobChanged(application);
    assert.deepEqual((await hearsList(phone)).atWork, [named(application)]);
    desk.moment();
    const waits = { ...named(application), kind: "form", key: `page:${last}` };
    assert.deepEqual((await hearsList(phone)).waiting, [waits]);
  }));

void test("a form that waited as ready when the app closed is to be filled again on the computer", () =>
  withPhones(async (desk) => {
    const { workspace } = desk;
    const { phone } = await paired(desk, "Rana’s phone");
    const { application } = await stopsShort(desk);
    const fill = await workspace(startRun(application, "codex"));
    await workspace(handOff(fill, { reason: "ready_to_submit", message: "Read it." }));
    await workspace(endRun(fill, "ended"));
    await workspace(noteClosedPages);
    desk.access.jobChanged(application);
    const [row] = (await hearsList(phone)).waiting;
    assert.deepEqual([row?.kind, row?.gone, row?.onComputer], ["form", "refill", true]);
  }));

const ASIDE = {
  "its place under Settled and the way back": [
    (id: number) => setSettled(id, true),
    (id: number) => setSettled(id, false),
  ],
  "a snooze that runs out": [
    (id: number) => setSnoozed(id, new Date(Date.now() + LOOK_MS + 1).toISOString()),
    undefined,
  ],
} as const;
for (const [what, [away, back]] of Object.entries(ASIDE))
  void test(
    `the next step of an application is asked anew after ${what}`,
    { timeout: 20_000 },
    async () => {
      mock.timers.enable({ apis: ["setInterval", "Date"], now: Date.now() });
      try {
        await withPhones(async (desk) => {
          const { phone } = await paired(desk, "Rana’s phone");
          const { workspace } = desk;
          const { application } = await stopsShort(desk);
          /** The step stood still for its moment, and the phone hears that it waits. */
          const stands = async () => {
            desk.moment();
            assert.equal((await hearsList(phone)).waiting[0]?.kind, "next");
          };
          desk.access.jobChanged(application);
          assert.deepEqual((await hearsList(phone)).atWork, [named(application)]);
          await stands();
          await workspace(away(application));
          assert.equal(await saysAgain(phone), "aside");
          if (back !== undefined) await workspace(back(application));
          assert.equal(await saysAgain(phone), "atWork");
          await stands();
        });
      } finally {
        mock.timers.reset();
      }
    },
  );

void test("a phone hears that a next step has yet to stand still, and nothing of it at work", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    await workspace(endRun(await workspace(startRun(application, "codex")), "ended"));
    const view = await viewOf(workspace, application);
    const moments: (() => void)[] = [];
    const waits = waitsNow({
      workspace,
      busy: () => false,
      page: () => "refused",
      later: (then) => moments.push(then),
      changed: () => undefined,
    });
    const seen = async (now = view) => {
      const job = await phoneJob({ workspace, waits }, now, NO_TAB);
      return [job.waits, job.settling];
    };
    assert.deepEqual(await seen(), [null, true]);
    assert.deepEqual(await seen({ ...view, goingOn: true }), [null, undefined]);
    for (const then of moments.splice(0)) then();
    assert.deepEqual(await seen(), ["form", undefined]);
  }));

void test("a next step that comes back stands still for a moment of its own", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    await workspace(endRun(await workspace(startRun(application, "codex")), "ended"));
    const moments: (() => void)[] = [];
    const waits = waitsNow({
      workspace,
      busy: () => false,
      page: () => undefined,
      later: (then) => moments.push(then),
      changed: () => undefined,
    });
    assert.equal(await waits(application), undefined);
    await workspace(setSettled(application, true));
    assert.equal(await waits(application), undefined);
    await workspace(setSettled(application, false));
    assert.equal(await waits(application), undefined);
    assert.equal(moments.length, 2);
    moments[0]?.();
    assert.deepEqual([await waits(application), waits.settling(application)], [undefined, true]);
    moments[1]?.();
    assert.equal((await waits(application))?.kind, "next");
  }));

void test("a next step that nothing started waits on the person beside its Continue, as in the list", () =>
  inWorkspace(async (workspace, folder) => {
    const application = await approvedFill(workspace, folder, [ORCHARD]);
    await workspace(endRun(await workspace(startRun(application, "codex")), "ended"));
    const view = await viewOf(workspace, application);
    const { retry, waits, ended } = await phoneViewOf(workspace, view);
    assert.deepEqual([retry, waits, ended], [{ searchModel: null }, "next", null]);
    // They took its tab at the computer since.
    const taken = await phoneViewOf(workspace, view, undefined, { persons: () => true });
    assert.deepEqual([taken.retry, taken.waits], [null, "form"]);
  }));

void test("a turn whose next step nothing starts waits on the person, once it stood a moment", () =>
  withPhones(async (desk) => {
    const { phone } = await paired(desk, "Rana’s phone");
    const { workspace, data, turns } = desk;
    const application = await approvedFill(workspace, data, [ORCHARD]);
    const last = (await workspace(runsOf(application))).at(-1);
    assert.ok(last);
    await workspace(endRun(last.id, "ended"));
    const hears = async (heard: Partial<NeedsYou>) => {
      assert.deepEqual(await phone.next(), changed(application));
      assert.deepEqual(await phone.next(), { type: "needsYou", waiting: [], ...heard });
    };
    desk.access.jobChanged(application);
    await hears({ atWork: [named(application)] });
    desk.moment();
    await hears({
      waiting: [{ ...named(application), kind: "next", key: `next:${String(last.id)}` }],
    });
    // The person pressed Continue, whose turn has not begun yet.
    turns.busy.add(application);
    desk.access.jobChanged(application);
    await hears({ atWork: [named(application)] });
  }));
