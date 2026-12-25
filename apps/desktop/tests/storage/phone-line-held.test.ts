// An application whose copy was sent while it stood in the line: a phone's press on it does what the
// same press at the computer does (fork-hold.ts). The store, the settings and Phone access are the
// real ones. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { test } from "node:test";
import { statusOf } from "@applycalm/core/applications";
import { forkApplication } from "@applycalm/core/forks";
import { moveApplication } from "@applycalm/core/tracking";
import { waitingLine } from "@applycalm/core/waiting-line";
import { type Asker, phoneAsker, Refused, THE_PAGE } from "../../src/main/asker.ts";
import { askedBy } from "../../src/main/fill-control.ts";
import { phoneTries } from "../../src/main/phone-retry.ts";
import { approvedFill, LINK, ORCHARD } from "./approved-fill.ts";
import { type Desk, deskOn } from "./phone-desk.ts";
import { started, type Started, withPhone } from "./phone-line-setup.ts";
import { phoneViewOf, viewOf } from "./phone-view.ts";

const LIMIT = { timeout: 20_000 };

/** An application that waits in the line for its form, and whose copy was sent since. */
async function heldInLine({ workspace }: Desk, { folder, jobs }: Started): Promise<number> {
  const first = await approvedFill(workspace, folder, [ORCHARD]);
  const copy = await workspace(forkApplication(folder, first));
  await jobs.goOnUnlessAtWork(first, LINK);
  assert.deepEqual(await workspace(waitingLine), [{ application: first, handedBack: false }]);
  await workspace(moveApplication(copy, "applied"));
  return first;
}

/** Nothing started, the application left the line, and only the computer says how to go on. */
async function isHeld({ workspace }: Desk, app: Started, held: number, before: number) {
  await app.until(() => !app.line.atWork(held));
  // The page reads the line, which takes the application out.
  assert.deepEqual((await app.line.view()).entries, []);
  assert.equal(await app.count(held), before);
  assert.equal(await workspace(statusOf(held)), "needs_you");
  const shown = await phoneViewOf(workspace, await viewOf(workspace, held));
  const { waits, onComputer, retry, busy, settling } = shown;
  assert.deepEqual(
    { waits, onComputer, retry, busy, settling },
    { waits: "agent", onComputer: true, retry: null, busy: false, settling: undefined },
  );
}

const ASKERS: Readonly<Record<string, (phone: number) => Asker>> = {
  "at the computer": () => THE_PAGE,
  "on a phone": (phone) => phoneAsker(() => true, phone),
};

for (const [where, askerOf] of Object.entries(ASKERS)) {
  void test(`Start now ${where} opens no form while another copy was sent`, LIMIT, (t) =>
    withPhone(async (desk, phone) => {
      const app = await started(desk, t.signal);
      const held = await heldInLine(desk, app);
      const before = await app.count(held);
      assert.equal(await app.line.startNow(held, askerOf(phone)), true);
      await isHeld(desk, app, held, before);
      // It took nothing from the application at work.
      assert.equal(app.jobs.working(app.first), true);
      await app.release();
      await app.quiet();
      assert.equal(await app.count(held), before);
    }),
  );

  void test(`Continue ${where} opens no form while another copy was sent`, LIMIT, (t) =>
    withPhone(async (desk, phone) => {
      const app = await started(desk, t.signal);
      const held = await heldInLine(desk, app);
      const before = await app.count(held);
      await app.jobs.quit();
      await desk.access.quit();
      const again = await deskOn(desk.data);
      try {
        await again.access.start();
        const next = await started(again, t.signal, false);
        await next.line.goOn(askerOf(phone));
        await isHeld(again, next, held, before);
      } finally {
        await again.access.quit();
      }
    }),
  );
}

void test("a phone's Try again is refused while another copy was sent", LIMIT, (t) =>
  withPhone(async (desk, phone) => {
    const { workspace } = desk;
    const app = await started(desk, t.signal, false);
    const held = await approvedFill(workspace, app.folder, [ORCHARD]);
    const copy = await workspace(forkApplication(app.folder, held));
    const presses = async () => {
      const asked = askedBy(
        phoneAsker(() => true, phone),
        app.jobs.stillCurrent(held),
      );
      const tab = { any: () => false, formsOf: app.heldForms };
      const services = { workspace, held: tab, runs: app.jobs };
      return phoneTries(services, await viewOf(workspace, held), asked);
    };
    await presses();
    await workspace(moveApplication(copy, "applied"));
    await assert.rejects(presses(), Refused);
  }),
);
