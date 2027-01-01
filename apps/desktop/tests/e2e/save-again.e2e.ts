// A change of an application that could not be saved is named over the page with Try again, which
// makes the same change, from its record and from its row in the sidebar (Next 897).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts save-again
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Locator, Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { keepSent, PLANNER, SENT } from "./follow-ups-steps.ts";
import { isolated } from "../../src/renderer/format.ts";
import { messagesOf, type Say } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/save-again");
mkdirSync(shots, { recursive: true });

/** Runs `sql` on the workspace of the app that runs on `userData`. */
function onDatabase(userData: string, sql: string) {
  const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
  try {
    db.exec(`PRAGMA busy_timeout = 5000; ${sql}`);
  } finally {
    db.close();
  }
}

/** What each change writes, by its table. */
const WRITES = [
  ["INSERT", "thread_state"],
  ["INSERT", "follow_ups"],
  ["UPDATE", "applications"],
  ["DELETE", "applications"],
] as const;
const refuses = (userData: string) =>
  onDatabase(
    userData,
    WRITES.map(
      ([act, table]) =>
        `CREATE TRIGGER refuse_${act}_${table} BEFORE ${act} ON ${table} BEGIN SELECT RAISE(ABORT, 'refused'); END;`,
    ).join(" "),
  );
const takesAgain = (userData: string) =>
  onDatabase(
    userData,
    WRITES.map(([act, table]) => `DROP TRIGGER refuse_${act}_${table};`).join(" "),
  );

interface Looking {
  readonly page: Page;
  readonly say: Say;
  readonly userData: string;
  readonly picture: (name: string) => Promise<unknown>;
}

/** The line over the page that says a change of the application `role` was not saved. */
const line = ({ page, say }: Looking, words: string, role: string) =>
  page.getByRole("alert").filter({ hasText: say(words, { role: isolated(role) }) });

/** Makes a change by `press` that can't be saved, and waits until `words` say so. */
async function fails(looking: Looking, words: string, role: string, press: () => Promise<unknown>) {
  refuses(looking.userData);
  await press();
  const notice = line(looking, words, role);
  await shown(notice, { timeout: STEP_MS });
  await looking.picture(words.replace("notSaved.", ""));
  return notice;
}

/** The same, and Try again fails once more and then saves it, with the focus given back. */
async function failsThenSaves(
  looking: Looking,
  {
    words,
    role,
    focus,
  }: { readonly words: string; readonly role: string; readonly focus: Locator },
  press: () => Promise<unknown>,
  saved: () => Promise<boolean>,
) {
  const { page, say, userData } = looking;
  const notice = await fails(looking, words, role, press);
  assert.equal(await saved(), false, `${words} was saved`);
  const again = notice.getByRole("button", { name: say("run.tryAgain") });
  await again.click();
  const twice = say("run.failedAgain", { words: "" }).trim();
  await shown(notice.getByText(twice), { timeout: STEP_MS });
  assert.equal(await again.evaluate((button) => button === document.activeElement), true);
  takesAgain(userData);
  await again.click();
  await shown(notice, { state: "detached", timeout: STEP_MS });
  assert.equal(await saved(), true, `${words} was not saved`);
  await focusOn(page, focus);
}

/** Waits until `control` has the focus, which went with no button into nowhere. */
async function focusOn(page: Page, control: Locator) {
  const deadline = Date.now() + STEP_MS;
  const has = async (): Promise<void> => {
    if ((await control.count()) > 0) {
      const focused = await control.evaluate((one) => one === document.activeElement);
      if (focused) return;
    }
    const now = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200));
    if (Date.now() > deadline) throw new Error(`The focus was on ${now}`);
    await setImmediate();
    await has();
  };
  await has();
}

const stateOf = (page: Page, id: string) =>
  page.evaluate(
    async (key) =>
      (await window.applycalm.listThreadStates()).find((one) => one.applicationId === key),
    id,
  );

const recordOf = async (page: Page, id: string): Promise<Locator> => {
  await page.evaluate((to) => {
    location.hash = `#applications/${to}`;
  }, id);
  const record = page.locator("[data-part=record]");
  await shown(record);
  return record;
};

const FIRST = "Garden Planner";
const SECOND = "Billing Analyst";

/** Pin, Snooze and Settle on the record of `id`, and the reminder of the application `sent`. */
async function onRecords(looking: Looking, id: string, sent: string) {
  const { page, say } = looking;
  const record = await recordOf(page, id);
  const button = (words: string) => record.getByRole("button", { name: say(words) });
  const press = (words: string) => button(words).click();
  // A list's choice goes with its list, so the application's own row gets the focus. A sent one has
  // none in the sidebar, so the open page's does (DESIGN.md, The record of an application).
  const own = page.locator(`[data-part=sidebar] a[href="#workspace/${id}"]`);
  const open = page.locator('[data-part=sidebar] a[href="#applications"]');
  await failsThenSaves(
    looking,
    { words: "notSaved.pinned", role: FIRST, focus: button("record.unpin") },
    () => press("record.pin"),
    async () => (await stateOf(page, id))?.pinned === true,
  );
  await failsThenSaves(
    looking,
    { words: "notSaved.snoozed", role: FIRST, focus: own },
    async () => {
      await record.getByRole("combobox", { name: say("record.snooze") }).click();
      await page.getByRole("option", { name: say("record.snoozeTomorrow") }).click();
    },
    async () => typeof (await stateOf(page, id))?.snoozedUntil === "string",
  );
  await failsThenSaves(
    looking,
    { words: "notSaved.settled", role: FIRST, focus: button("record.unsettle") },
    () => press("record.settle"),
    async () => typeof (await stateOf(page, id))?.settledAt === "string",
  );
  const other = await recordOf(page, sent);
  await failsThenSaves(
    looking,
    {
      words: "notSaved.followUp",
      role: SENT.roleTitle ?? "",
      focus: open,
    },
    async () => {
      await other.getByRole("combobox", { name: say("followUp.set") }).click();
      await page.getByRole("option").first().click();
    },
    () =>
      page.evaluate(
        async (key) =>
          (await window.applycalm.listApplications()).find((one) => one.id === key)?.followUpOn !==
          undefined,
        sent,
      ),
  );
}

/** The changes of the sidebar's row menu, of which the last to fail shows first. */
async function inRowMenu(looking: Looking, id: string, search: { id: string; name: string }) {
  const { page, say, userData, picture } = looking;
  const row = page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: new RegExp(SECOND, "u") });
  const pick = async (words: string) => {
    await row.click({ button: "right" });
    await page
      .getByRole("dialog")
      .getByRole("option", { name: say(words), exact: true })
      .click();
  };
  const dismiss = (notice: Locator) =>
    notice.getByRole("button", { name: say("errors.dismiss") }).click();
  await failsThenSaves(
    looking,
    { words: "notSaved.moved", role: SECOND, focus: row },
    async () => {
      await pick("searches.move");
      await page.getByRole("option", { name: search.name }).click();
    },
    async () => (await stateOf(page, id))?.searchId === search.id,
  );
  await staysAway(page, id, row);
  // Two failures: the newer shows, says that there is one more, and gives way to the older.
  const older = await fails(looking, "notSaved.renamed", SECOND, async () => {
    await pick("commands.rename");
    const field = page.getByRole("textbox", { name: say("commands.nameField") });
    await field.fill("Billing");
    await field.press("Enter");
  });
  await pick("record.pin");
  const newer = line(looking, "notSaved.pinned", SECOND);
  await shown(newer.getByText(say("notSaved.more_one")), { timeout: STEP_MS });
  assert.equal(await older.count(), 0);
  await picture("two");
  await dismiss(newer);
  await shown(older);
  await dismiss(older);
  await focusOn(page, row);
  takesAgain(userData);
  await asksEachTime(looking, id, pick, dismiss);
}

/** Once the person pressed elsewhere, a later change of the lists takes no focus back. */
async function staysAway(page: Page, id: string, row: Locator) {
  const { searchId = null } = (await stateOf(page, id)) ?? {};
  await page.locator("[data-part=record] h2").click();
  const puts = (search: string | null) =>
    page.evaluate((to) => window.applycalm.putInSearch(to), { application: id, search });
  const old = await row.elementHandle();
  await puts(null);
  await until("the row in another list", async () =>
    (await old?.evaluate((one) => one.isConnected)) ? undefined : true,
  );
  await shown(row);
  assert.equal(await page.evaluate(() => document.activeElement === document.body), true);
  await puts(searchId);
}

/** Archive and Delete ask before each try, also the one after a failure. */
async function asksEachTime(
  looking: Looking,
  id: string,
  pick: (words: string) => Promise<void>,
  dismiss: (notice: Locator) => Promise<void>,
) {
  const { page, say, userData } = looking;
  const asked = page.getByRole("alertdialog");
  const says = (words: string) => asked.getByRole("button", { name: say(words) }).click();
  const archived = await fails(looking, "notSaved.archived", SECOND, async () => {
    await pick("commands.archive");
    await says("commands.archive");
  });
  takesAgain(userData);
  await archived.getByRole("button", { name: say("run.tryAgain") }).click();
  await shown(asked.getByText(say("commands.archiveTitle"), { exact: true }));
  const status = () =>
    page.evaluate(
      async (key) =>
        (await window.applycalm.listApplications()).find((one) => one.id === key)?.status,
      id,
    );
  await says("commands.cancel");
  assert.equal(await status(), "inProgress", "the question archives nothing");
  await dismiss(archived);
  const deleted = await fails(looking, "notSaved.deleted", SECOND, async () => {
    await pick("commands.deleteAsk");
    await says("commands.delete");
  });
  takesAgain(userData);
  await deleted.getByRole("button", { name: say("run.tryAgain") }).click();
  await shown(asked.getByText(say("commands.deleteTitle"), { exact: true }));
  const rows = () => page.evaluate(async () => (await window.applycalm.listApplications()).length);
  assert.equal(await rows(), 3, "the question deletes nothing");
  // An undo that can still be made speaks first (Next 996).
  await shown(page.locator("[data-part=undo]"), { state: "detached", timeout: STEP_MS });
  await says("commands.delete");
  await until("the word that it was saved", async () =>
    (await page.locator("[data-part=undo-said]").textContent()) === say("notSaved.savedNow")
      ? true
      : undefined,
  );
  await shown(deleted, { state: "detached", timeout: STEP_MS });
  assert.equal(await rows(), 2);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, a change of an application that could not be saved has Try again`,
    LIMIT,
    async () => {
      const userData = freshFolder(`save-again-${language}`);
      const atWork = { ...PLANNER, status: "in_progress" } as const;
      const second = { ...atWork, roleTitle: SECOND, sourceUrl: "http://127.0.0.1:1/b" };
      const [planner = "", analyst = "", sent = ""] = await keepSent(userData, [
        [atWork, undefined],
        [second, undefined],
        [SENT, undefined],
      ]);
      const app = await startApp(userData, { language, appearance });
      try {
        const { page } = app;
        await setPageSize(page, { width: 1280, height: 800 });
        const picture = (name: string) =>
          page.screenshot({ path: join(shots, `${language}-${appearance}-${name}.png`) });
        const looking = { page, say: messagesOf(language), userData, picture };
        await onRecords(looking, planner, sent);
        const name = "Garden jobs";
        const search = await page.evaluate((words) => window.applycalm.addSearch(words), name);
        await inRowMenu(looking, analyst, { id: search, name });
      } finally {
        await app.close();
      }
    },
  );

void test("the app stayed in the background", neverInFront);
