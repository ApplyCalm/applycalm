// A change of an application that could not be saved is named over the page with Try again, which
// makes the same change, from its record and from its row in the sidebar (Next 897).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts save-again
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Locator, Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, STEP_MS, watchFront } from "./app.ts";
import { keepSent, PLANNER, SENT } from "./follow-ups-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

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

const TABLES = ["thread_state", "follow_ups"] as const;
const refuses = (userData: string) =>
  onDatabase(
    userData,
    TABLES.map(
      (table) =>
        `CREATE TRIGGER refuse_${table} BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT, 'refused'); END;`,
    ).join(" "),
  );
const takesAgain = (userData: string) =>
  onDatabase(userData, TABLES.map((table) => `DROP TRIGGER refuse_${table};`).join(" "));

interface Looking {
  readonly page: Page;
  readonly say: Say;
  readonly userData: string;
  readonly picture: (name: string) => Promise<unknown>;
}

/** Makes a change by `press` that can't be saved, tries it again twice, and waits until `saved`. */
async function failsThenSaves(
  { page, say, userData, picture }: Looking,
  { role, name }: { readonly role: string; readonly name: string },
  press: () => Promise<unknown>,
  saved: () => Promise<boolean>,
) {
  refuses(userData);
  await press();
  const notice = page.getByRole("alert").filter({ hasText: role });
  await shown(notice, { timeout: STEP_MS });
  assert.equal(await saved(), false, `${name} was saved`);
  await picture(name);
  const again = notice.getByRole("button", { name: say("run.tryAgain") });
  await again.click();
  const twice = say("run.failedAgain", { words: "" }).trim();
  await shown(notice.getByText(twice), { timeout: STEP_MS });
  assert.equal(await again.evaluate((button) => button === document.activeElement), true);
  takesAgain(userData);
  await again.click();
  await shown(notice, { state: "detached", timeout: STEP_MS });
  assert.equal(await saved(), true, `${name} was not saved`);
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

/** Pin, Snooze and Settle on the record of `id`, and the reminder of the application `sent`. */
async function onRecords(looking: Looking, id: string, sent: string) {
  const { page, say } = looking;
  const record = await recordOf(page, id);
  const press = (words: string) => record.getByRole("button", { name: say(words) }).click();
  const role = PLANNER.roleTitle ?? "";
  await failsThenSaves(
    looking,
    { role, name: "record-pin" },
    () => press("record.pin"),
    async () => (await stateOf(page, id))?.pinned === true,
  );
  await failsThenSaves(
    looking,
    { role, name: "record-snooze" },
    async () => {
      await record.getByRole("combobox", { name: say("record.snooze") }).click();
      await page.getByRole("option", { name: say("record.snoozeTomorrow") }).click();
    },
    async () => typeof (await stateOf(page, id))?.snoozedUntil === "string",
  );
  await failsThenSaves(
    looking,
    { role, name: "record-settle" },
    () => press("record.settle"),
    async () => typeof (await stateOf(page, id))?.settledAt === "string",
  );
  const other = await recordOf(page, sent);
  await failsThenSaves(
    looking,
    { role: SENT.roleTitle ?? "", name: "record-follow-up" },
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

/** Settle and Snooze in the row menu of the sidebar. */
async function inRowMenu(looking: Looking, id: string) {
  const { page, say } = looking;
  const role = "Billing Analyst";
  const row = page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: new RegExp(role, "u") });
  const pick = async (words: string) => {
    await row.click({ button: "right" });
    await page
      .getByRole("dialog")
      .getByRole("option", { name: say(words), exact: true })
      .click();
  };
  await failsThenSaves(
    looking,
    { role, name: "row-snooze" },
    async () => {
      await pick("record.snooze");
      await page.getByRole("option", { name: say("record.snoozeTomorrow") }).click();
    },
    async () => typeof (await stateOf(page, id))?.snoozedUntil === "string",
  );
  // A snoozed row stands in a folded group, so it comes back first.
  await page.evaluate((key) => window.applycalm.setSnoozed({ application: key, until: null }), id);
  await failsThenSaves(
    looking,
    { role, name: "row-settle" },
    () => pick("record.settle"),
    async () => typeof (await stateOf(page, id))?.settledAt === "string",
  );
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
      const second = { ...atWork, roleTitle: "Billing Analyst", sourceUrl: "http://127.0.0.1:1/b" };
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
        await inRowMenu(looking, analyst);
      } finally {
        await app.close();
      }
    },
  );

void test("the app stayed in the background", neverInFront);
