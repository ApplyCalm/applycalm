import assert from "node:assert/strict";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import {
  browserBar,
  click,
  handoff,
  read,
  SUMMARY,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { appWith, attachmentShot, toFitCard } from "./fit-steps.ts";
import {
  firstTurnCalls,
  heard,
  JOB,
  send,
  shownId,
  siteCard,
  toldTasks,
  untilKind,
} from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const form = forms.pageUrl("greenhouse");
const shots = join(import.meta.dirname, "../../dist/e2e/shared-tab");
mkdirSync(shots, { recursive: true });
const fill = { calls: [read, type("First name *", "Rana")], waits: true };
const other = {
  calls: firstTurnCalls(form).map((call) =>
    call.name === "ac_job_record" ? { ...call, arguments: { ...JOB, role: "Map Designer" } } : call,
  ),
};

const rows = (page: Page, say: Say) =>
  page.getByRole("navigation", { name: say("frame.workingOn") });

async function startNew(page: Page, say: Say) {
  await rows(page, say)
    .getByRole("button", { name: say("start.newApplication"), exact: true })
    .click();
  await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
}

async function checkControl(page: Page, say: Say, name: string) {
  const bar = browserBar(page);
  const take = bar.getByRole("button", { name: say("browser.takeControl") });
  const save = bar.getByRole("button", { name: say("browser.saveJob") });
  await shown(bar.getByRole("status"));
  await attachmentShot(page, join(shots, name + ".png"));
  assert.equal(await bar.getByRole("status").innerText(), say("browser.agentDriving"));
  assert.equal(await save.isDisabled(), true);
  assert.equal(await bar.getByRole("button", { name: say("browser.handBack") }).count(), 0);
  assert.equal(
    await page.getByRole("button", { name: say("composer.stop"), exact: true }).count(),
    0,
  );
  await take.click({ timeout: STEP_MS });
  await shown(bar.getByText(say("browser.personDriving")), { timeout: STEP_MS });
  await shown(bar.getByRole("button", { name: say("browser.saveJob"), disabled: false }));
  assert.equal(await take.count(), 0);
  assert.equal(await bar.getByRole("button", { name: say("browser.handBack") }).count(), 0);
}

for (const language of ["en", "ar"] as const) {
  const say = messagesOf(language);
  for (const destination of ["new", "saved"]) {
    const name = `${language}-${destination}`;
    void test(`Take control follows the fill across applications in ${name}`, LIMIT, async () => {
      const turns = turnsIn(language, form, [fill]);
      const saved = destination === "saved";
      const app = await appWith(
        name,
        language,
        saved ? [other, ...turns] : turns,
        saved ? "light" : "dark",
      );
      const { page } = app;
      try {
        if (saved) {
          await send(page, say, forms.pageUrl("employer"));
          await siteCard(page, say, form);
          await untilEnded(page, "ended");
          await startNew(page, say);
        }
        await toFill(page, say, form);
        const owner = shownId(page);
        await shown(browserBar(page).getByRole("button", { name: say("browser.takeControl") }));
        if (saved) {
          await rows(page, say)
            .getByRole("link", { name: /Map Designer/ })
            .click();
          await siteCard(page, say, form);
          assert.notEqual(shownId(page), owner);
        } else await startNew(page, say);
        await checkControl(page, say, name);
        await rows(page, say).locator(`a[href$="workspace/${owner}"]`).click();
        await shown(browserBar(page).getByRole("button", { name: say("browser.handBack") }));
        await untilEnded(page, "ended: tookControl");
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        await app.close();
      }
    });
  }
}

void test("a late Take control cannot interrupt a later fill of the same job", LIMIT, async () => {
  const app = await appWith("late-take", "en", turnsIn("en", form, [fill, fill]));
  const say = messagesOf("en");
  const { page } = app;
  try {
    await toFill(page, say, form);
    const id = shownId(page);
    const bar = browserBar(page);
    const take = bar.getByRole("button", { name: say("browser.takeControl") });
    const activity = () => page.evaluate((job) => window.applycalm.getJobActivity(job), id);
    const first = await activity();
    assert.ok(first.turnId !== undefined);
    await take.click();
    await untilEnded(page, "ended: tookControl");
    await bar.getByRole("button", { name: say("browser.handBack") }).click();
    await shown(take, { timeout: STEP_MS });
    const next = await activity();
    assert.notEqual(next.turnId, first.turnId);
    assert.equal(next.drives, true);
    await page.evaluate(({ job, turn }) => window.applycalm.takeControl(job, turn), {
      job: id,
      turn: first.turnId,
    });
    assert.deepEqual(await activity(), next);
    await take.click();
    await untilEnded(page, "ended: tookControl");
  } finally {
    await app.close();
  }
});

const second = form + "?other";

void test("a new job's agent reads nothing of the form still in the tab", LIMIT, async () => {
  const say = messagesOf("en");
  const filled = [read, type("First name *", "Rana"), read, handoff("button_needs_human", "Look.")];
  // The new job's agent reads the tab before it opens its own link.
  const early = { calls: [read, ...other.calls] };
  const turns = [...turnsIn("en", form, [{ calls: filled }]), early];
  const app = await appWith("reads-own", "en", turns);
  const { page } = app;
  try {
    await toFill(page, say, form, "handoff");
    await untilEnded(page, "ended");
    const reads = () =>
      heard(app.userData, "ac_browser_snapshot").map((one) => JSON.stringify(one));
    const before = reads();
    assert.match(before.at(-1) ?? "", /Rana/);
    await startNew(page, say);
    await send(page, say, forms.pageUrl("employer"));
    await siteCard(page, say, form);
    const [first = "", own = "", ...more] = reads().slice(before.length);
    assert.match(first, /The tab shows no page yet/);
    assert.match(own, /Careers at Orchard Lane/);
    assert.deepEqual(more, []);
  } finally {
    await app.close();
  }
});
const paused = { calls: [read, handoff("button_needs_human", "Review the form.")] };

async function reopenPaused(page: Page, say: Say) {
  await toFill(page, say, form, "handoff");
  const first = shownId(page);
  await untilEnded(page, "ended");
  const waiting = await page.evaluate((id) => window.applycalm.getJob(id), first);
  assert.equal(waiting.application.status, "needsYou");
  await startNew(page, say);
  const fit = await toFitCard(page, say, { link: second, form: second });
  await fit.getByRole("button", { name: say("fit.tailor") }).click();
  await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
  await page.getByRole("button", { name: say("workspace.approveCv") }).click();
  await untilKind(page, "filled");
  const active = shownId(page);
  assert.notEqual(active, first);
  await openJob(page, say, first);
  await shown(page.getByText("Review the form."), { timeout: STEP_MS });
  return { first, active };
}

/** Starts the open application, which waits in the line while the other's turn is at work. */
async function startNow(page: Page, say: Say) {
  const waits = page.locator("[data-part=waits-in-line]");
  await shown(waits, { timeout: STEP_MS });
  await waits.getByRole("button", { name: say("line.start"), exact: true }).click();
}

const openJob = (page: Page, say: Say, id: string) =>
  rows(page, say).locator(`a[href$="workspace/${id}"]`).click();

for (const action of ["Space", "double click", "refusal"]) {
  void test(`Hand back needs its own press after ${action}`, LIMIT, async () => {
    const say = messagesOf("en");
    const endsWhen = join(freshFolder("shared-key"), "finish");
    const refused = { calls: [...fill.calls, click("Submit application")], waits: true };
    const turn = action === "refusal" ? refused : { calls: fill.calls, endsWhen };
    // The fill after Hand back opens its own form first.
    const own = { name: "ac_browser_navigate", arguments: { target: { kind: "confirmed-form" } } };
    const again = { ...fill, calls: [read, own, ...fill.calls] };
    const next = turnsIn("en", second, [turn, again]);
    const turns = [...turnsIn("en", form, [paused]), ...next.slice(1)];
    const app = await appWith("shared-" + action, "en", turns);
    const { page } = app;
    const bar = browserBar(page);
    const take = bar.getByRole("button", { name: say("browser.takeControl") });
    const back = bar.getByRole("button", { name: say("browser.handBack") });
    try {
      const { first, active } = await reopenPaused(page, say);
      // The paused job shows its own tab, which is the person's whoever fills in the other's.
      await shown(back, { timeout: STEP_MS });
      assert.equal(await take.count(), 0);
      const pressed = action === "refusal" ? first : active;
      if (action !== "refusal") {
        await openJob(page, say, active);
        await shown(take, { timeout: STEP_MS });
        assert.equal(await back.count(), 0);
        if (action === "Space") {
          await take.focus();
          await page.keyboard.down("Space");
          writeFileSync(endsWhen, "");
        } else await take.click();
      }
      await shown(bar.getByText(say("browser.personDriving")), { timeout: STEP_MS });
      await shown(back, { timeout: STEP_MS });
      if (action === "Space") await page.keyboard.up("Space");
      if (action === "double click") await back.dispatchEvent("click", { detail: 2 });
      if (action !== "refusal")
        await untilEnded(page, action === "Space" ? "ended" : "ended: tookControl");
      const job = await page.evaluate((id) => window.applycalm.getJob(id), pressed);
      assert.equal(job.working, false);
      if (action === "refusal") assert.equal(job.application.status, "needsYou");
      if (action === "refusal") {
        const otherJob = await page.evaluate((id) => window.applycalm.getJobActivity(id), active);
        assert.ok(otherJob.working && otherJob.personsTab);
      }
      await back.click();
      if (action === "refusal") await startNow(page, say);
      await shown(take, { timeout: STEP_MS });
      const driver = await page.evaluate(() => window.applycalm.getBrowserActivity());
      assert.ok(typeof driver === "object" && driver.application === pressed);
      assert.deepEqual(
        forms.requests.filter((request) => request.submit),
        [],
      );
    } finally {
      writeFileSync(endsWhen, "");
      await app.close();
    }
  });
}

for (const action of ["en", "ar", "retry", "driving"] as const) {
  const language = action === "ar" ? "ar" : "en";
  void test(`Take control while the other job stops (${action})`, LIMIT, async () => {
    const say = messagesOf(language);
    const folder = freshFolder("hand-back-" + action);
    const stopAsked = join(folder, "asked");
    const stopsWhen = join(folder, "release");
    const calls = action === "driving" ? fill.calls : [...fill.calls, click("Submit application")];
    const next = turnsIn(language, second, [{ calls, waits: true, stopAsked, stopsWhen }, fill]);
    const turns = [...turnsIn(language, form, [paused]), ...next.slice(1)];
    const app = await appWith("hand-back-" + action + "-app", language, turns);
    const { page } = app;
    const bar = browserBar(page);
    const take = bar.getByRole("button", { name: say("browser.takeControl") });
    const back = bar.getByRole("button", { name: say("browser.handBack") });
    try {
      const { first, active } = await reopenPaused(page, say);
      const tasks = toldTasks(app.userData);
      const retry = action === "retry" || action === "driving";
      await shown(back, { timeout: STEP_MS });
      if (retry) await page.evaluate((id) => window.applycalm.tryJobAgain(id), first);
      else await back.click();
      await startNow(page, say);
      const deadline = Date.now() + STEP_MS;
      while (!existsSync(stopAsked)) {
        assert.ok(Date.now() < deadline, "Hand back never stopped the earlier turn");
        await setImmediate();
      }
      if (action === "retry")
        await page.evaluate(async (id) => {
          await window.applycalm.tryJobAgain(id);
          await window.applycalm.handBack(id);
        }, first);
      const activity = await page.evaluate(() => window.applycalm.getBrowserActivity());
      assert.ok(typeof activity === "object" && activity.application === first);
      await shown(take);
      if (!retry) await attachmentShot(page, join(shots, language + "-starting.png"));
      await take.click();
      assert.equal(await page.evaluate(() => window.applycalm.getBrowserActivity()), "person");
      await shown(bar.getByText(say("browser.personDriving")));
      writeFileSync(stopsWhen, "");
      await shown(back, { timeout: STEP_MS });
      await untilEnded(page, "ended: tookControl");
      assert.deepEqual(toldTasks(app.userData), tasks);
      // The other job's form stayed in a tab of its own, which its page shows again.
      await openJob(page, say, active);
      await shown(back, { timeout: STEP_MS });
      assert.equal(await page.evaluate((id) => window.applycalm.reviewForm(id), active), true);
      assert.equal(
        forms.requests.some((request) => request.submit),
        false,
      );
    } finally {
      writeFileSync(stopsWhen, "");
      await app.close();
    }
  });
}

void test(
  "a Hand back while another job fills waits in the line and leaves the fill alone",
  LIMIT,
  async () => {
    const next = turnsIn("en", second, [fill]);
    const turns = [...turnsIn("en", form, [paused]), ...next.slice(1)];
    const app = await appWith("waiting-hand-back", "en", turns);
    try {
      const { page } = app;
      const { first, active } = await reopenPaused(page, messagesOf("en"));
      const line = await page.evaluate(async (id) => {
        await window.applycalm.handBack(id);
        return window.applycalm.getLine();
      }, first);
      assert.equal(line.running, active);
      assert.deepEqual(line.entries, [{ application: first, why: "turn", room: true }]);
      const activity = await page.evaluate((id) => window.applycalm.getJobActivity(id), active);
      assert.equal(activity.drives, true);
    } finally {
      await app.close();
    }
  },
);

void test("Take control updates the bar before a slow stop finishes", LIMIT, async () => {
  const say = messagesOf("en");
  const stopsWhen = join(freshFolder("shared-stop"), "finish");
  const app = await appWith("shared-slow", "en", turnsIn("en", form, [{ ...fill, stopsWhen }]));
  const { page } = app;
  const bar = browserBar(page);
  const take = bar.getByRole("button", { name: say("browser.takeControl") });
  try {
    await toFill(page, say, form);
    const id = shownId(page);
    await startNew(page, say);
    await take.click();
    await shown(bar.getByText(say("browser.personDriving")), { timeout: STEP_MS });
    const activity = await page.evaluate((job) => window.applycalm.getJobActivity(job), id);
    assert.ok(activity.working && activity.personsTab);
    assert.equal(await take.count(), 0);
    assert.equal(
      await bar.getByRole("button", { name: say("browser.saveJob") }).isDisabled(),
      true,
    );
    writeFileSync(stopsWhen, "");
    await shown(bar.getByRole("button", { name: say("browser.saveJob"), disabled: false }));
  } finally {
    writeFileSync(stopsWhen, "");
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
