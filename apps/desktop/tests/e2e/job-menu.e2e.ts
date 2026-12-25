import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { DATABASE_FILE, storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, shownWhen, startApp, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/job-menu");
mkdirSync(shots, { recursive: true });
const name = "Garden Planner";
const seed = async (folder: string) => {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const job = {
    company: "Orchard Lane",
    roleTitle: name,
    location: null,
    sourceUrl: "http://127.0.0.1:1/planner",
    status: "in_progress",
  } as const;
  return Effect.runPromise(
    Effect.provide(
      Effect.gen(function* () {
        const id = yield* addApplication(job);
        yield* addApplication({
          ...job,
          company: null,
          roleTitle: null,
          sourceUrl: "http://127.0.0.1:1/new",
        });
        return String(id);
      }),
      storageLayer(workspace),
    ),
  );
};

const sidebar = (page: Page) => page.locator("[data-part=sidebar]");
const row = (page: Page) => sidebar(page).getByRole("link", { name: /Garden Planner/u });
const menu = (page: Page) => page.getByRole("dialog");
const option = (page: Page, label: string) =>
  menu(page).getByRole("option", { name: label, exact: true });
/** Opens the row's job. The page opens it a moment after the press, which closes any menu. */
const open = async (page: Page) => {
  await row(page).click();
  await shown(row(page).and(page.locator('[aria-current="page"]')));
  await shown(page.locator("[data-part=agent]"));
};
/** The day it stands for follows the name of the choice. */
const tomorrow = (page: Page, say: Say) =>
  menu(page).getByRole("option", { name: say("record.snoozeTomorrow") });

async function openMenu(page: Page, say: Say, language: string) {
  const job = row(page);
  await shown(job);
  const before = page.url();
  await job.click({ button: "right" });
  await shown(menu(page).getByRole("combobox"));
  assert.equal(page.url(), before);
  assert.equal(await menu(page).getByRole("option").count(), 12);
  for (const key of [
    "commands.open",
    "find.label",
    "commands.record",
    "record.pin",
    "record.settle",
    "record.snooze",
    "commands.rename",
    "record.markUnread",
    "commands.copyId",
    "fork.make",
    "commands.archive",
    "commands.deleteAsk",
  ])
    await shown(option(page, say(key)));
  await page.screenshot({ path: join(shots, language + "-menu.png") });
  await page.keyboard.press("Escape");
  await shown(menu(page), { state: "hidden" });
  assert.ok(await job.evaluate((el) => el === document.activeElement));
  await page.keyboard.press("Tab");
  const more = sidebar(page).getByRole("button", { name: say("commands.jobMenu", { role: name }) });
  await shown(more);
  assert.ok(await more.evaluate((el) => el === document.activeElement));
  await page.keyboard.press("Enter");
  await option(page, say("commands.record")).click();
  await shown(page.locator("[data-part=record]").getByRole("heading", { name }));
}

async function organize(page: Page, say: Say, id: string, language: string) {
  const job = row(page);
  await job.hover();
  await sidebar(page)
    .getByRole("button", { name: say("commands.jobMenu", { role: name }) })
    .click();
  await option(page, say("record.pin")).click();
  const record = page.locator("[data-part=record]");
  await shown(record.getByRole("button", { name: say("record.unpin") }));
  await shown(job.locator("svg.lucide-pin"));
  assert.equal(
    await sidebar(page).locator("nav[aria-labelledby] li [data-role]").first().textContent(),
    name,
  );
  await job.press("Shift+F10");
  await shown(option(page, say("record.unpin")));
  await option(page, say("record.snooze")).click();
  await page.screenshot({ path: join(shots, language + "-snooze.png") });
  await tomorrow(page, say).click();
  await shown(record.getByRole("button", { name: say("record.unsnooze") }));
  await shown(job.locator("svg.lucide-clock"));
  const state = await page.evaluate(
    async (key) => (await window.applycalm.listThreadStates()).find((x) => x.applicationId === key),
    id,
  );
  assert.ok(state?.pinned && state.snoozedUntil);
  const back = new Date(state.snoozedUntil);
  const today = new Date();
  const morning = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1, 9);
  assert.equal(back.getTime(), morning.getTime());
  await job.click({ button: "right" });
  await shown(option(page, say("record.unsnooze")));
  await option(page, say("commands.open")).click();
  await shownWhen(page, ({ key }) => location.hash === "#workspace/" + key, { key: id });
}

async function archive(page: Page, say: Say, id: string, language: string) {
  const field = sidebar(page).getByRole("searchbox");
  await field.fill("Garden");
  const results = page.getByRole("navigation", { name: say("frame.searchResults") });
  const job = results.getByRole("link", { name: /Garden Planner/u });
  await shown(job);
  const confirm = page.getByRole("alertdialog");
  for (const keep of [true, false]) {
    await job.click({ button: "right" });
    await option(page, say("commands.archive")).click();
    await shown(confirm);
    await shown(confirm.getByText(name, { exact: true }));
    if (keep) {
      await page.screenshot({ path: join(shots, language + "-confirm.png") });
      const edges = await confirm.locator("bdi").evaluateAll((items) =>
        items.map((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const rect = range.getBoundingClientRect();
          return Math.round(document.dir === "rtl" ? rect.right : rect.left);
        }),
      );
      assert.equal(edges[0], edges[1]);
      await page.keyboard.press("Escape");
      await shown(confirm, { state: "hidden" });
      assert.ok(await job.evaluate((element) => element === document.activeElement));
      assert.equal(
        (await page.evaluate((key) => window.applycalm.getRecord(key), id)).application.status,
        "inProgress",
      );
    } else
      await confirm.getByRole("button", { name: say("commands.archive"), exact: true }).click();
  }
  await shownWhen(page, ({ key }) => location.hash === "#applications/" + key, { key: id });
  await shown(page.locator("[data-part=record]"));
  assert.equal(
    (await page.evaluate((key) => window.applycalm.getRecord(key), id)).application.status,
    "archived",
  );
  await field.fill("");
  await shown(row(page), { state: "detached" });
}

for (const language of ["en", "ar"] as const) {
  void test("sidebar job actions and archive confirmation in " + language, LIMIT, async () => {
    const folder = freshFolder("job-menu-" + language);
    const id = await seed(folder);
    const app = await startApp(folder, {
      language,
      appearance: language === "en" ? "light" : "dark",
    });
    try {
      const { page } = app;
      const say = messagesOf(language);
      await setPageSize(page, { width: 1280, height: 800 });
      await openMenu(page, say, language);
      await organize(page, say, id, language);
      await archive(page, say, id, language);
    } finally {
      await app.close();
    }
  });
}
for (const language of ["en", "ar"] as const) {
  void test("the overlay job menu uses the Context Menu key in " + language, LIMIT, async () => {
    const folder = freshFolder("overlay-job-" + language);
    await seed(folder);
    const appearance = language === "en" ? "dark" : "light";
    const app = await startApp(folder, { language, appearance });
    const say = messagesOf(language);
    try {
      const { page } = app;
      await setPageSize(page, { width: 960, height: 640 });
      await page.locator("[data-part=sidebar-button]").click();
      const job = row(page);
      await shown(job);
      await job.press("ContextMenu");
      await shown(option(page, say("commands.archive")));
      await page.screenshot({ path: join(shots, language + "-overlay.png") });
      await option(page, say("commands.archive")).click();
      const question = page.getByRole("alertdialog");
      await shown(question);
      await page.screenshot({ path: join(shots, language + "-overlay-confirm.png") });
      await question.getByRole("button", { name: say("commands.cancel") }).click();
      await shown(question, { state: "hidden" });
      assert.equal(await page.locator("[data-overlay]").count(), 0);
    } finally {
      await app.close();
    }
  });
}

void test("a job with no company or next step uses one compact line", LIMIT, async () => {
  const folder = freshFolder("job-menu-compact");
  await seed(folder);
  const app = await startApp(folder, { language: "en", appearance: "light" });
  try {
    await setPageSize(app.page, { width: 1280, height: 800 });
    const jobs = sidebar(app.page).locator("nav[aria-labelledby] li a");
    await shown(jobs.nth(1));
    const heights = await jobs.evaluateAll((items) =>
      items.map((el) => el.getBoundingClientRect().height).toSorted((a, b) => a - b),
    );
    assert.deepEqual(heights, [32, 44]);
  } finally {
    await app.close();
  }
});
const say = messagesOf("en");
type JobCheck = (page: Page, id: string, folder: string) => Promise<void>;
async function withJob(check: JobCheck, language: "en" | "ar" = "en") {
  const folder = freshFolder("job-menu-edge");
  const id = await seed(folder);
  const appearance = language === "en" ? "light" : "dark";
  const app = await startApp(folder, { language, appearance });
  try {
    await setPageSize(app.page, { width: 1280, height: 640 });
    await shown(row(app.page));
    await check(app.page, id, folder);
  } finally {
    await app.close();
  }
}

void test("Find from the active record opens the job activity", LIMIT, () =>
  withJob(async (page, id) => {
    await row(page).press("Shift+F10");
    await option(page, say("commands.record")).click();
    await shown(page.locator("[data-part=record]"));
    await page.keyboard.press("ControlOrMeta+k");
    await menu(page)
      .getByRole("option", { name: /Find in activity/u })
      .click();
    assert.equal(await page.evaluate(() => location.hash), "#workspace/" + id);
    await shown(page.getByRole("searchbox", { name: say("find.label") }));
  }),
);

void test("Archive stays inside a short window and Escape returns to the menu button", LIMIT, () =>
  withJob(async (page) => {
    await sidebar(page).getByRole("searchbox").fill("Garden");
    await shown(page.getByRole("navigation", { name: say("frame.searchResults") }));
    await row(page).hover();
    const button = sidebar(page).getByRole("button", {
      name: say("commands.jobMenu", { role: name }),
    });
    await button.click();
    const action = option(page, say("commands.archive"));
    await shown(action);
    assert.ok(
      await action.evaluate((element) => element.getBoundingClientRect().bottom <= innerHeight),
    );
    await page.keyboard.press("Escape");
    await shown(menu(page), { state: "hidden" });
    assert.ok(await button.evaluate((element) => element === document.activeElement));
  }),
);

function refuseThreadWrite(folder: string) {
  const db = new DatabaseSync(join(folder, "workspace", DATABASE_FILE));
  try {
    db.exec(
      "CREATE TRIGGER refuse_pin BEFORE INSERT ON thread_state BEGIN SELECT RAISE(ABORT, 'refused'); END",
    );
  } finally {
    db.close();
  }
}

void test("a refused pin tells the person the job did not change", LIMIT, () =>
  withJob(async (page, id, folder) => {
    refuseThreadWrite(folder);
    await row(page).press("Shift+F10");
    await option(page, say("record.pin")).click();
    await shown(page.getByRole("alert").filter({ hasText: /\S/u }), { timeout: 5000 });
    assert.equal(
      await page.evaluate(
        async (key) =>
          (await window.applycalm.listThreadStates()).some(
            (state) => state.applicationId === key && state.pinned,
          ),
        id,
      ),
      false,
    );
  }),
);

for (const language of ["en", "ar"] as const) {
  void test("a failed snooze names the previous job in " + language, LIMIT, () =>
    withJob(async (page, id, folder) => {
      const words = messagesOf(language);
      refuseThreadWrite(folder);
      await open(page);
      const other = sidebar(page).locator('a[href^="#workspace/"]').filter({ hasNotText: name });
      const next = await other.getAttribute("href");
      assert.ok(next && next !== "#workspace/" + id);
      await row(page).press("Shift+F10");
      await option(page, words("record.snooze")).click();
      await tomorrow(page, words).evaluate((element, href) => {
        if (!(element instanceof HTMLElement)) throw new Error("Missing Snooze option");
        element.click();
        location.hash = href;
      }, next);
      await shown(other.and(page.locator('[aria-current="page"]')), { timeout: 5000 });
      const alert = page.getByRole("alert").filter({ hasText: /\S/u });
      await shown(alert, { timeout: 5000 });
      assert.ok((await alert.textContent())?.includes(name));
      await page.screenshot({ path: join(shots, language + "-save-failed.png") });
      await alert.getByRole("button", { name: words("errors.dismiss") }).click();
      await shown(alert, { state: "detached" });
      assert.equal((await page.evaluate(() => window.applycalm.listThreadStates())).length, 0);
    }, language),
  );
}

void test("Settings closes on the record when archive finishes underneath it", LIMIT, () =>
  withJob(async (page, id) => {
    await open(page);
    await row(page).press("Shift+F10");
    await option(page, say("commands.archive")).click();
    const confirm = page.getByRole("alertdialog");
    await shown(confirm);
    await confirm.getByRole("button", { name: say("commands.archive") }).evaluate((element) => {
      if (!(element instanceof HTMLButtonElement)) throw new Error("Missing Archive button");
      element.click();
      location.hash = "settings/general";
    });
    await shown(page.locator("[data-section=general]"));
    const record = page.locator('[data-part="record"]');
    await shown(record);
    assert.equal(await record.evaluate((part) => part.closest("[inert]") !== null), true);
    await page.getByRole("button", { name: say("settings.close") }).click();
    await shown(page.locator("[data-section=general]"), { state: "detached" });
    assert.equal(await page.evaluate(() => location.hash), "#applications/" + id);
  }),
);

void test("opening Settings dismisses an unanswered archive question", LIMIT, () =>
  withJob(async (page, id) => {
    await row(page).press("Shift+F10");
    await option(page, say("commands.archive")).click();
    await shown(page.getByRole("alertdialog"));
    await page.evaluate(() => {
      location.hash = "settings/general";
    });
    await shown(page.locator("[data-section=general]"));
    assert.equal(await page.locator('[role="alertdialog"]').count(), 0);
    await page.getByRole("button", { name: say("settings.close") }).click();
    const status = await page.evaluate(
      async (key) => (await window.applycalm.getRecord(key)).application.status,
      id,
    );
    assert.equal(status, "inProgress");
  }),
);

void test("Shift+Tab reaches the preceding job's menu button", LIMIT, () =>
  withJob(async (page) => {
    const jobs = sidebar(page).locator("nav[aria-labelledby] li");
    await jobs.nth(1).getByRole("link").press("Shift+Tab");
    assert.ok(
      await jobs
        .first()
        .locator("button")
        .evaluate((el) => el === document.activeElement),
    );
  }),
);

for (const width of [960, 1280]) {
  void test("Pin and Snooze keep the row focused at width " + width, LIMIT, () =>
    withJob(async (page) => {
      await setPageSize(page, { width, height: 640 });
      if (width === 960) await page.locator("[data-part=sidebar-button]").click();
      const job = row(page);
      for (const action of ["record.pin", "record.snooze"] as const) {
        await job.press("Shift+F10");
        await option(page, say(action)).click();
        if (action === "record.snooze") await tomorrow(page, say).click();
        await shown(menu(page), { state: "hidden" });
        assert.equal(await job.count(), 1);
        assert.ok(await job.evaluate((el) => el === document.activeElement));
      }
    }),
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
