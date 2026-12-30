// What a phone asks for while the agent works on another application waits in the line (ARCHITECTURE
// §8). The AI is the scripted stand-in. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts phone-line
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { LinePresses } from "../../../mobile/src/jobs/line-presses.ts";
import { lineRows } from "../../../mobile/src/screens/line-rows.ts";
import { startFormServer } from "../forms/server.ts";
import { fakeHarnessFile, LIMIT, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { importTurn } from "./fit-steps.ts";
import { firstTurnCalls, JOB, send, shownId } from "./job-steps.ts";
import type { Say } from "./messages.ts";
import { startPhone } from "./phone-app.ts";
import { withPhone } from "./phone-person.ts";
import { HERE } from "./phone-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("greenhouse");

/** A first turn that has read its job and works until it is stopped. */
const AT_WORK = { calls: firstTurnCalls(FORM).slice(0, 3), waits: true };

/** Sends `link` from a new application page, and gives the application's number. */
async function starts(page: Page, say: Say, link: string): Promise<string> {
  await page.goto("applycalm://app/index.html#workspace/new");
  await send(page, say, link);
  return until("its number", () => shownId(page) || undefined);
}

/** Waits until the agent works on `application`. */
const atWork = (page: Page, application: string) =>
  until("it at work", async () => {
    const { running } = await page.evaluate(() => window.applycalm.getLine());
    return running.includes(application) ? true : undefined;
  });

void test(
  "the person moves, starts and takes out what waits from the list of the phone app",
  LIMIT,
  async () => {
    const turns = [importTurn("en"), AT_WORK, AT_WORK];
    const { app, say, phone, invite } = await withPhone("phone-line-list", "en", turns);
    phone.leave();
    const mine = await startPhone(phone.own, invite);
    try {
      const { page } = app;
      await atWork(page, await starts(page, say, FORM));
      // Its row has no company to name until the agent has read the job.
      await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
      const waiting = [
        await starts(page, say, `${FORM}?birch`),
        await starts(page, say, `${FORM}?cedar`),
        await starts(page, say, `${FORM}?dune`),
      ];
      const presses = new LinePresses(mine.link);
      /** The rows of the phone's list once they are `order`. */
      const rows = (order: readonly (string | undefined)[]) =>
        until(`the line ${order.join(" ")}`, () => {
          const view = mine.link.view();
          const now = view.state === "paired" && view.line ? lineRows(view.line) : [];
          const same = now.map(({ application }) => application).join() === order.join();
          return same ? now : undefined;
        });
      const [birch, cedar, dune = ""] = waiting;
      const last = (await rows(waiting)).at(-1);
      // All are on one website, so another could pass it there.
      assert.deepEqual([last?.starts, last?.down], ["front", undefined]);
      const input = { application: dune, before: last?.up?.before ?? null };
      await presses.press({ name: "moveInLine", input });
      const [, moved] = await rows([birch, dune, cedar]);
      assert.deepEqual(moved?.says, { kind: "waitsForSite", name: JOB.company });
      await presses.press({
        name: "stopJob",
        input: { application: birch ?? "", inLine: true },
      });
      await rows([dune, cedar]);
      // Start next puts it first in the line and stops nobody.
      const atWorkNow = await page.evaluate(async () => (await window.applycalm.getLine()).running);
      await presses.press({ name: "startWaiting", input: cedar ?? "" });
      assert.equal(presses.shown().told, undefined);
      await rows([cedar, dune]);
      const { running: still } = await page.evaluate(() => window.applycalm.getLine());
      assert.deepEqual(still, atWorkNow);
      await page.evaluate((id) => window.applycalm.stopJob(id), still[0] ?? "");
      await until("the phone to show it at work", () => {
        const view = mine.link.view();
        const running = view.state === "paired" ? view.line?.running : undefined;
        return running?.application === cedar ? true : undefined;
      });
      await rows([dune]);
      const line = await page.evaluate(() => window.applycalm.getLine());
      assert.deepEqual([line.running, line.entries.length], [[cedar], 1]);
    } finally {
      mine.link.back();
      await app.close();
    }
  },
);

void test("after a restart the line goes on once the person asks on the phone", LIMIT, async () => {
  const turns = [importTurn("en"), AT_WORK];
  const { app, say, phone, invite, folder } = await withPhone("phone-line-restart", "en", turns);
  phone.leave();
  let [first, waiting] = ["", ""];
  try {
    first = await starts(app.page, say, FORM);
    await shown(app.page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
    waiting = await starts(app.page, say, `${FORM}?birch`);
  } finally {
    await app.close();
  }
  // The turn the app closed on goes on by itself, and is over once it asks.
  const script = { turns: [{ calls: firstTurnCalls(FORM).slice(3) }, AT_WORK] };
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify(script)}\n`);
  const again = await startApp(folder, undefined, HERE);
  const mine = await startPhone(phone.own, invite);
  try {
    const kept = await until("the line to stand still on the phone", () => {
      const view = mine.link.view();
      if (view.state !== "paired" || view.line?.running !== null) return undefined;
      const asks = view.waiting?.some((one) => one.application === first && one.kind === "site");
      return asks === true ? view.line : undefined;
    });
    const entries = kept.entries.map(({ application, why }) => [application, why]);
    assert.deepEqual(entries, [[waiting, "restart"]]);
    const presses = new LinePresses(mine.link);
    await presses.press({ name: "goOnWithLine" });
    assert.equal(presses.shown().told, undefined);
    await atWork(again.page, waiting);
  } finally {
    mine.link.back();
    await again.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
