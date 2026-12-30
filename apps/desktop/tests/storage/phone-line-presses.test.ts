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
      await app.until(async () => (await app.line.view()).running.length === 0);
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

void test("the person starts at once what a phone, allowed no more, had woken", LIMIT, (t) =>
  withPhone((desk, phone) =>
    afterRestart({ desk, signal: t.signal }, async (_again, app, waited) => {
      let allowed = true;
      await app.line.goOn(phoneAsker(() => allowed, phone));
      assert.equal(await whyOf(app, waited), "turn");
      const before = await app.count(waited);
      // Phone access goes off, which takes no phone away.
      allowed = false;
      assert.equal(await app.line.startNow(waited), "first");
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

// The person removes the phone between the press's own step and the start of its turn. Each round
// removes it one question later, until the turn has a run and is the person's to stop.
void test("an entry whose phone is removed right after its Start now waits on", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal);
    const waited = await readJob(desk.workspace, app.folder);
    await app.jobs.goOnUnlessAtWork(waited, LINK);
    const before = await app.count(waited);
    let refusals = 0;
    app.places.now = 2;
    for (let allowed = 1; (await app.count(waited)) === before; allowed += 1) {
      assert.ok(allowed < 30, "The turn starts in the end");
      let asked = 0;
      const removed = phoneAsker(() => (asked += 1) <= allowed, phone);
      // A phone removed while its press is kept hears that it may not, and one removed later starts
      // a turn that ends before its run.
      await app.line
        .startNow(waited, removed)
        .catch((error: unknown) => assert.match(String(error), /not allowed any more/));
      await app.until(async () => !app.line.atWork(waited) || (await app.count(waited)) > before);
      if ((await app.count(waited)) > before) break;
      refusals += 1;
      assert.equal(await app.line.placeOf(waited), "waits");
      assert.equal(await whyOf(app, waited), "restart");
      // It still stands there for the person, so the computer offers no Try again for it.
      assert.equal(await notes(desk.workspace, waited), 0);
    }
    assert.ok(refusals > 0);
    await app.release();
    await app.quiet();
  }),
);

void test("the person's own Continue starts what a removed phone left in the line", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const app = await started(desk, t.signal);
    const waited = await readJob(desk.workspace, app.folder);
    await app.jobs.goOnUnlessAtWork(waited, LINK);
    const before = await app.count(waited);
    let asked = 0;
    // The person removes it once the turn is on its way.
    const removed = phoneAsker(() => (asked += 1) <= 2, phone);
    app.places.now = 2;
    assert.equal(await app.line.startNow(waited, removed), "started");
    await app.until(() => !app.line.atWork(waited));
    // The one at work works on.
    assert.equal(app.jobs.working(app.first), true);
    await app.release();
    await app.until(async () => (await app.line.view()).running.length === 0);
    assert.equal(await app.count(waited), before);
    await app.line.goOn();
    await app.began(waited, before);
    await app.quiet();
  }),
);
