// A phone's Continue and Start now on what the person asked for at the computer (ARCHITECTURE §8):
// the entry stays the person's, and a phone removed before the turn starts starts nothing. The
// store, the settings and Phone access are the real ones. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { waitingLine } from "@applycalm/core/waiting-line";
import { phoneAsker } from "../../src/main/asker.ts";
import { LINK } from "./approved-fill.ts";
import { type Desk, deskOn } from "./phone-desk.ts";
import { notes, readJob, started, type Started, withPhone } from "./phone-line-setup.ts";

const LIMIT = { timeout: 20_000 };

const askerOf = async ({ access }: Desk, phone: number) =>
  phoneAsker((await access.allowed(phone)) ?? assert.fail("The phone is allowed"), phone);

/** Why each entry of the line has not started, by its application. */
const whyOf = async ({ line }: Started, application: number) =>
  (await line.view()).entries.find((one) => one.application === String(application))?.why;

/** The app started again beside an entry of the person's from before, with another one at work. */
async function afterRestart(
  { desk, signal }: { readonly desk: Desk; readonly signal: AbortSignal },
  body: (again: Desk, app: Started, waited: number) => Promise<void>,
): Promise<void> {
  const before = await started(desk, signal);
  const waited = await readJob(desk.workspace, before.folder);
  await before.jobs.goOnUnlessAtWork(waited, LINK);
  await before.jobs.quit();
  await desk.access.quit();
  const again = await deskOn(desk.data);
  try {
    await again.access.start();
    await body(again, await started(again, signal), waited);
  } finally {
    await again.access.quit();
  }
}

/** The phone's Continue, after which the entry waits for the turn at work alone. */
async function goesOn(desk: Desk, app: Started, waited: number, phone: number): Promise<void> {
  await app.line.goOn(await askerOf(desk, phone));
  assert.equal(await whyOf(app, waited), "turn");
}

void test("a phone's Continue starts nothing once the phone is removed", LIMIT, (t) =>
  withPhone((desk, phone) =>
    afterRestart({ desk, signal: t.signal }, async (again, app, waited) => {
      await goesOn(again, app, waited, phone);
      const before = await app.count(waited);
      await again.access.remove(phone);
      await app.release();
      await app.until(async () => (await app.line.view()).running === null);
      assert.equal(await app.count(waited), before);
      // It waits for the person's own Continue again, as before the phone pressed it.
      assert.equal(await whyOf(app, waited), "restart");
      assert.deepEqual(await again.workspace(waitingLine), [
        { application: waited, handedBack: false },
      ]);
      await app.line.goOn();
      await app.began(waited, before);
      await app.quiet();
    }),
  ),
);

void test("a phone's Continue goes on once its turn comes while the phone is allowed", LIMIT, (t) =>
  withPhone((desk, phone) =>
    afterRestart({ desk, signal: t.signal }, async (again, app, waited) => {
      await goesOn(again, app, waited, phone);
      const before = await app.count(waited);
      await app.release();
      await app.began(waited, before);
      await app.quiet();
    }),
  ),
);

void test("what the person asks for after a phone's Continue is theirs alone", LIMIT, (t) =>
  withPhone((desk, phone) =>
    afterRestart({ desk, signal: t.signal }, async (again, app, waited) => {
      await goesOn(again, app, waited, phone);
      await app.jobs.goOnUnlessAtWork(waited, LINK);
      const before = await app.count(waited);
      await again.access.remove(phone);
      await app.release();
      await app.began(waited, before);
      await app.quiet();
    }),
  ),
);

void test("a phone removed right after its Start now stops nobody and starts nothing", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal);
    const waited = await readJob(desk.workspace, app.folder);
    await app.jobs.goOnUnlessAtWork(waited, LINK);
    const before = await app.count(waited);
    let asked = 0;
    // The person removes it between the press's own step and the start of its turn.
    const removed = phoneAsker(() => (asked += 1) === 1, phone);
    assert.equal(await app.line.startNow(waited, removed), true);
    await app.until(() => !app.line.atWork(waited));
    assert.equal(await app.count(waited), before);
    assert.equal(app.jobs.working(app.first), true);
    // The computer offers Try again for it.
    assert.equal(await notes(desk.workspace, waited), 1);
    assert.deepEqual(await app.line.placeOf(waited), "out");
    await app.release();
    await app.quiet();
  }),
);
