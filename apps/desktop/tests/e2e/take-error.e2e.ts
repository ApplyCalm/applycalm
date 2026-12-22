import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import type { Page } from "playwright-core";
import {
  browserBar,
  handoff,
  read,
  SUMMARY,
  tabPage,
  toFill,
  turnsIn,
  type,
} from "./fill-steps.ts";
import { appWith, attachmentShot, fitCard, importCvs, toFitCard } from "./fit-steps.ts";
import { askedAt, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const background = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const form = forms.pageUrl("greenhouse");
const shots = join(import.meta.dirname, "../../dist/e2e/take-error");
mkdirSync(shots, { recursive: true });

async function waitForStop(asked: string) {
  const deadline = Date.now() + STEP_MS;
  while (!existsSync(asked)) {
    if (Date.now() > deadline) throw new Error("The harness did not receive Stop");
    await setImmediate();
  }
}

// Restore the table before the turn saves its end. Only the handoff lookup should fail.
async function failLookup(folder: string, asked: string, take: () => Promise<void>) {
  const db = new DatabaseSync(join(folder, "workspace", DATABASE_FILE));
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec("ALTER TABLE agent_runs RENAME TO unavailable_runs");
    try {
      await take();
      await waitForStop(asked);
    } finally {
      db.exec("ALTER TABLE unavailable_runs RENAME TO agent_runs");
    }
  } finally {
    db.close();
  }
}

async function checkSmallWindow(page: Page, language: string) {
  await setPageSize(page, { width: 960, height: 640 });
  const title = page.locator("#add-job");
  await shown(title);
  await attachmentShot(page, join(shots, language + "-small.png"));
  assert.ok(
    await title.evaluate((node) => {
      const panel = node.parentElement;
      return (
        panel !== null && node.getBoundingClientRect().top >= panel.getBoundingClientRect().top
      );
    }),
    "The error notice must leave the Add a job heading in view",
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `a failed handoff lookup from Take control reaches the error notice in ${language}`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder("take-cues-" + language);
      const stopAsked = join(folder, "asked");
      const stopsWhen = join(folder, "release");
      const fill = {
        calls: [read, type("First name *", "Rana")],
        waits: true,
        stopAsked,
        stopsWhen,
      };
      const app = await appWith(
        "take-error-" + language,
        language,
        turnsIn(language, form, [fill]),
      );
      const { page } = app;
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await toFill(page, say, form);
        const job = shownId(page);
        const rows = page.getByRole("navigation", { name: say("frame.workingOn") });
        await rows.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
        await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
        const bar = browserBar(page);
        const take = bar.getByRole("button", { name: say("browser.takeControl") });
        await shown(take);
        await failLookup(app.userData, stopAsked, () => take.click());
        await shown(bar.getByText(say("browser.personDriving")));
        writeFileSync(stopsWhen, "");
        await shown(bar.getByRole("button", { name: say("browser.saveJob"), disabled: false }));
        const notice = page.locator('[data-part="error-notice"]');
        await shown(notice, { timeout: STEP_MS });
        const log = join(app.userData, "logs", "errors.log");
        const expected = join(folder, "expected.log");
        renameSync(log, expected);
        assert.match(readFileSync(expected, "utf8"), / takeControl\n.*no such table: agent_runs/s);
        assert.equal((await page.evaluate(() => window.applycalm.getErrors()))?.count, 1);
        await attachmentShot(page, join(shots, language + "-notice.png"));
        await checkSmallWindow(page, language);
        await notice.getByRole("button", { name: say("errors.dismiss") }).click();
        await shown(notice, { state: "detached" });
        const view = await page.evaluate((id) => window.applycalm.getJob(id), job);
        assert.equal(view.working, false);
        const end = view.runs.at(-1)?.events.at(-1);
        assert.ok(end?.kind === "ended" && end.reason === "tookControl");
        assert.equal(await tabPage(app, form).locator("#first_name").inputValue(), "Rana");
        assert.deepEqual(errors, []);
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        writeFileSync(stopsWhen, "");
        await app.close();
      }
    },
  );
}

for (const language of ["en", "ar"] as const) {
  void test(
    `Reload keeps the page after a failed handoff lookup in ${language}`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder("reload-cues-" + language);
      const stopAsked = join(folder, "asked");
      const stopsWhen = join(folder, "release");
      const fill = {
        calls: [read, type("First name *", "Rana")],
        waits: true,
        stopAsked,
        stopsWhen,
      };
      const app = await appWith(
        "reload-error-" + language,
        language,
        turnsIn(language, form, [fill]),
      );
      const { page } = app;
      try {
        await toFill(page, say, form);
        const rows = page.getByRole("navigation", { name: say("frame.workingOn") });
        await rows.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
        const bar = browserBar(page);
        await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
        await shown(bar.getByRole("button", { name: say("browser.takeControl") }));
        const loaded = tabPage(app, form).waitForEvent("load");
        await failLookup(app.userData, stopAsked, () =>
          bar.getByRole("button", { name: say("browser.reload") }).click(),
        );
        writeFileSync(stopsWhen, "");
        await loaded;
        await shown(bar.getByRole("button", { name: say("browser.saveJob"), disabled: false }));
        await attachmentShot(page, join(shots, language + "-reload.png"));
        assert.equal(await bar.getByText(say("browser.trouble")).count(), 0);
        await shown(page.locator('[data-part="error-notice"]'));
        const log = join(folder, "expected.log");
        renameSync(join(app.userData, "logs", "errors.log"), log);
        assert.match(readFileSync(log, "utf8"), / takeControl\n.*no such table: agent_runs/s);
        assert.equal((await page.evaluate(() => window.applycalm.getErrors()))?.count, 1);
        await shown(bar.getByText(say("browser.personDriving")));
        assert.equal(await tabPage(app, form).locator("#first_name").inputValue(), "");
      } finally {
        writeFileSync(stopsWhen, "");
        await app.close();
      }
    },
  );

  void test(
    `Hand back shows a failed save and can be tried again in ${language}`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const paused = { calls: [read, handoff("button_needs_human", "Review the form.")] };
      const fill = { calls: [read, type("First name *", "Rana")], waits: true };
      const app = await appWith(
        "back-error-" + language,
        language,
        turnsIn(language, form, [paused, fill]),
      );
      const { page } = app;
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const db = new DatabaseSync(join(app.userData, "workspace", DATABASE_FILE));
      try {
        await toFill(page, say, form, "handoff");
        const bar = browserBar(page);
        const back = bar.getByRole("button", { name: say("browser.handBack") });
        await shown(back);
        db.exec("PRAGMA busy_timeout = 5000");
        db.exec(`CREATE TRIGGER refuse_hand_back BEFORE UPDATE OF status ON applications
        WHEN NEW.status = 'in_progress' BEGIN SELECT RAISE(ABORT, 'Hand back refused'); END`);
        const notice = page.locator('[data-part="error-notice"]');
        await back.click();
        await shown(notice, { timeout: STEP_MS });
        await shown(back);
        await attachmentShot(page, join(shots, language + "-back.png"));
        assert.deepEqual(errors, []);
        const log = join(freshFolder("back-log-" + language), "expected.log");
        renameSync(join(app.userData, "logs", "errors.log"), log);
        assert.match(readFileSync(log, "utf8"), / jobAction\n.*Hand back refused/s);
        assert.equal((await page.evaluate(() => window.applycalm.getErrors()))?.count, 1);
        await notice.getByRole("button", { name: say("errors.dismiss") }).click();
        db.exec("DROP TRIGGER refuse_hand_back");
        await back.click();
        const take = bar.getByRole("button", { name: say("browser.takeControl") });
        await shown(take, { timeout: STEP_MS });
        await take.click();
        assert.deepEqual(
          forms.requests.filter((request) => request.submit),
          [],
        );
      } finally {
        db.close();
        await app.close();
      }
    },
  );
}

void test("a failed click takeover reaches the same notice as Take control", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = freshFolder("click-cues");
  const stopAsked = join(folder, "asked");
  const stopsWhen = join(folder, "release");
  const fill = { calls: [read, type("First name *", "Rana")], waits: true, stopAsked, stopsWhen };
  const app = await appWith("click-error", "en", turnsIn("en", form, [fill]));
  const { page } = app;
  try {
    await toFill(page, say, form);
    const rows = page.getByRole("navigation", { name: say("frame.workingOn") });
    await rows.getByRole("button", { name: say("start.newApplication"), exact: true }).click();
    await shown(page.getByRole("heading", { name: say("start.newApplication"), exact: true }));
    const bar = browserBar(page);
    await shown(bar.getByRole("button", { name: say("browser.takeControl") }));
    await failLookup(app.userData, stopAsked, () =>
      tabPage(app, form).locator("#first_name").click(),
    );
    writeFileSync(stopsWhen, "");
    await shown(page.locator('[data-part="error-notice"]'));
    const log = join(folder, "expected.log");
    renameSync(join(app.userData, "logs", "errors.log"), log);
    assert.match(readFileSync(log, "utf8"), / takeControl\n.*no such table: agent_runs/s);
    assert.equal((await page.evaluate(() => window.applycalm.getErrors()))?.count, 1);
    await shown(bar.getByText(say("browser.personDriving")));
  } finally {
    writeFileSync(stopsWhen, "");
    await app.close();
  }
});

for (const language of ["en", "ar"] as const) {
  void test(`the fit card reports a failed CV choice in ${language}`, LIMIT, async () => {
    const say = messagesOf(language);
    const app = await appWith("choice-error-" + language, language, turnsIn(language, form, []));
    const { page } = app;
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const db = new DatabaseSync(join(app.userData, "workspace", DATABASE_FILE));
    try {
      await importCvs(page);
      const card = await toFitCard(page, say, { link: form, form });
      db.exec("PRAGMA busy_timeout = 5000");
      db.exec(`CREATE TRIGGER refuse_choice BEFORE UPDATE OF cv_id ON applications
        BEGIN SELECT RAISE(ABORT, 'CV choice refused'); END`);
      const notice = page.locator('[data-part="error-notice"]');
      await card.getByRole("button", { name: say("fit.tailor") }).click();
      await shown(notice, { timeout: STEP_MS });
      await attachmentShot(page, join(shots, language + "-choice.png"));
      assert.deepEqual(errors, []);
      const log = join(freshFolder("choice-log-" + language), "expected.log");
      renameSync(join(app.userData, "logs", "errors.log"), log);
      assert.match(readFileSync(log, "utf8"), / jobAction\n.*CV choice refused/s);
      assert.equal((await page.evaluate(() => window.applycalm.getErrors()))?.count, 1);
      const retry = card.getByRole("button", { name: say("fit.tailor"), disabled: false });
      await shown(retry);
      await notice.getByRole("button", { name: say("errors.dismiss") }).click();
      db.exec("DROP TRIGGER refuse_choice");
      await retry.click();
      await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
    } finally {
      db.close();
      await app.close();
    }
  });
}

// Both presses reach the same card before its saved answer can replace it.
const pressTwice = (button: HTMLElement | SVGElement) => {
  if (!(button instanceof HTMLButtonElement)) throw new Error("Expected a button");
  button.click();
  button.click();
};

for (const twice of ["site", "choice", "skip"]) {
  void test(`two presses on the ${twice} card save once without an error`, LIMIT, async () => {
    const say = messagesOf("en");
    const app = await appWith("twice-" + twice, "en", turnsIn("en", form, []));
    const { page } = app;
    try {
      await importCvs(page);
      await send(page, say, form);
      const site = await siteCard(page, say, form);
      const confirm = site.getByRole("button", { name: say("site.confirm") });
      if (twice === "site") await confirm.evaluate(pressTwice);
      else await confirm.click();
      const fit = await fitCard(page, say);
      if (twice === "skip") {
        await fit.getByRole("button", { name: say("fit.skip") }).evaluate(pressTwice);
        await shown(fit.getByText(say("fit.skipped"), { exact: true }), { timeout: STEP_MS });
      } else {
        const tailor = fit.getByRole("button", { name: say("fit.tailor") });
        if (twice === "choice") await tailor.evaluate(pressTwice);
        else await tailor.click();
        await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
      }
      assert.equal(await page.evaluate(() => window.applycalm.getErrors()), undefined);
    } finally {
      await app.close();
    }
  });
}

void test("an old site answer leaves the current site waiting", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await appWith("changed-site", "en", turnsIn("en", form, []));
  const { page } = app;
  try {
    await importCvs(page);
    await send(page, say, form);
    await siteCard(page, say, form);
    const application = shownId(page);
    const { hostname: domain } = new URL(form);
    const cards = [
      { application, domain: "previous.example", asked: await askedAt(page), confirmed: true },
      { application, domain, asked: "2026-01-05T09:00:00.000Z", confirmed: true },
    ];
    await page.evaluate(async (stale) => {
      for (const answer of stale) await window.applycalm.answerSite(answer);
    }, cards);
    assert.equal(await page.evaluate(() => window.applycalm.getErrors()), undefined);
    const site = await siteCard(page, say, form);
    await site.getByRole("button", { name: say("site.confirm") }).click();
    await fitCard(page, say);
  } finally {
    await app.close();
  }
});

void test("a late Codex effort pick leaves Pi selected without an error", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await appWith("changed-agent", "en", turnsIn("en", form, []));
  const { page } = app;
  try {
    await importCvs(page);
    await toFitCard(page, say, { link: form, form });
    const result = await page.evaluate(async (application) => {
      await window.applycalm.changeSettings({ piModel: "openai/sample" });
      const selected = await window.applycalm.pickJobAgent({
        application,
        pi: true,
        model: "openai/sample",
      });
      const late = await window.applycalm.pickJobAgent({ application, effort: "high" });
      return { agent: (await window.applycalm.getJob(application)).agent, selected, late };
    }, shownId(page));
    assert.equal(result.selected, true);
    assert.equal(result.late, false);
    assert.equal(result.agent.pi, true);
    assert.equal(result.agent.model, "openai/sample");
    assert.equal(await page.evaluate(() => window.applycalm.getErrors()), undefined);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front", background);
