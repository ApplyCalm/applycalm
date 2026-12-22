// Settings' Restore from a copy through the real app (PRD §5): the person reads what will happen,
// says yes, and the app starts again on the exported workspace, with the one of before set aside.
// The hidden run picks the folder the test names in place of the system's chooser.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts restore
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { backupDatabase, storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { chromium, type Page } from "playwright-core";
import { exportWorkspace } from "../../src/main/workspace-export.ts";
import { appearIn } from "./appear.ts";
import {
  assertNoErrorsLogged,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";
import { shownWhen } from "./shown.ts";

const neverInFront = watchFront();
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "restore");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const kept = (company: string) => ({
  company,
  roleTitle: "Support Engineer",
  location: null,
  sourceUrl: `https://jobs.example.com/${company.toLowerCase().replaceAll(" ", "-")}`,
  status: "inbox" as const,
});

/** Runs `effect` on the database in `folder`, and closes it. */
const inWorkspace = <A, E>(folder: string, effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
  Effect.runPromise(effect.pipe(Effect.provide(storageLayer(folder)), Effect.scoped));

const companies = async (folder: string) =>
  (await inWorkspace(folder, listApplications)).map((each) => String(each.company)).toSorted();

/** Reads `look` until it gives something, or fails after STEP_MS. */
async function until<T>(what: string, look: () => T | undefined | Promise<T | undefined>) {
  const deadline = Date.now() + STEP_MS;
  const found = async (): Promise<T> => {
    const value = await look();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error(`No ${what} in time`);
    await setImmediate();
    return found();
  };
  return found();
}

/** The process that has the app's lock on `userData`, as Chromium names it in the lock's link. */
function lockedBy(userData: string): number | undefined {
  try {
    return Number(readlinkSync(join(userData, "SingletonLock")).split("-").at(-1));
  } catch {
    return undefined;
  }
}

const portFile = (userData: string) => join(userData, "DevToolsActivePort");
const portOf = (userData: string) =>
  existsSync(portFile(userData)) ? readFileSync(portFile(userData), "utf8").split("\n")[0] : "";

/** The page of the app that started itself again on `userData`, and the way to end that app. */
async function startedAgain(userData: string, before: string | undefined) {
  const port = await until("DevTools port", () => {
    const now = portOf(userData);
    return now === "" || now === before ? undefined : now;
  });
  const address = `http://127.0.0.1:${port}`;
  await until("window", async () => {
    const pages = await fetch(`${address}/json/list`).then((answer) => answer.text());
    return pages.includes("applycalm://") || pages.includes("index.html") ? true : undefined;
  });
  const browser = await chromium.connectOverCDP(address, { timeout: STEP_MS });
  const page = browser.contexts()[0]?.pages()[0];
  if (page === undefined) throw new Error("The app's window has no page");
  return { page, close: () => browser.close() };
}

/** Ends the app this test's own restore started, by the lock on the test's own folder. */
async function endAgain(userData: string) {
  const id = lockedBy(userData);
  if (id === undefined) return;
  process.kill(id, "SIGTERM");
  await until("end of the app", () => (lockedBy(userData) === undefined ? true : undefined));
}

async function openData(page: Page, say: Say) {
  await page.evaluate(() => {
    location.hash = "settings";
  });
  const settings = page.getByRole("dialog", { name: say("frame.settings"), exact: true });
  await settings
    .getByRole("navigation", { name: say("settings.sections") })
    .getByRole("link", { name: say("settings.data.nav"), exact: true })
    .click();
  return settings;
}

/** A workspace with one job, its export, and a job added since. */
async function madeUp(language: "en" | "ar") {
  const userData = freshFolder(`restore-${language}`);
  const folder = join(userData, "workspace");
  mkdirSync(folder);
  await inWorkspace(folder, addApplication(kept("Orchard Lane")));
  const copy = await exportWorkspace(folder, freshFolder(`restore-copies-${language}`), {
    backupDb: (target) => inWorkspace(folder, backupDatabase(target)),
  });
  await inWorkspace(folder, addApplication(kept("Alder Works")));
  return { userData, folder, copy };
}

/** Finds the exported job, and no later one, in the app that started itself again. */
async function showsRestored(userData: string, port: string | undefined) {
  const { page, close } = await startedAgain(userData, port);
  try {
    await page.evaluate(() => {
      location.hash = "applications";
    });
    await shown(page.getByText("Orchard Lane").first(), { timeout: STEP_MS });
    assert.equal(await page.getByText("Alder Works").count(), 0);
  } finally {
    await close();
  }
}

for (const language of ["en", "ar"] as const) {
  void test(`in ${language}, a workspace comes back from its export`, LIMIT, async () => {
    const say = messagesOf(language);
    const { userData, folder, copy } = await madeUp(language);
    const choose = (chosen: string) => writeFileSync(join(userData, "chosen-folder"), chosen);
    const app = await startApp(userData, { language, appearance: "light" });
    try {
      const { page } = app;
      const settings = await openData(page, say);
      const restore = settings.getByRole("button", { name: say("settings.data.restore") });
      choose(freshFolder(`restore-empty-${language}`));
      await restore.click();
      await shown(settings.getByText(say("settings.data.restoreRefused.notWorkspace")));
      await page.screenshot({ path: join(shots, `${language}-refused.png`) });
      choose(copy);
      await restore.click();
      const asks = page.getByRole("alertdialog", { name: say("settings.data.restoreAsk") });
      await shown(asks.getByText(copy, { exact: true }));
      await shown(asks.getByText(/workspace-before-restore-\d{8}-\d{6}$/));
      for (const appearance of ["light", "dark"] as const) {
        await appearIn(page, appearance);
        await shown(asks);
        await page.screenshot({ path: join(shots, `${language}-${appearance}.png`) });
      }
      await asks.getByRole("button", { name: say("settings.data.restoreCancel") }).click();
      await shownWhen(
        page,
        () => document.querySelector("[role=alertdialog]") === null,
        {},
        { timeout: STEP_MS },
      );
      assert.ok(!readdirSync(userData).some((name) => name.startsWith("workspace-")));
      await restore.click();
      await shown(asks);
      const port = portOf(userData);
      await asks.getByRole("button", { name: say("settings.data.restoreConfirm") }).click();
      await app.quits();
      await showsRestored(userData, port);
    } finally {
      await app.close();
      await endAgain(userData);
    }
    assertNoErrorsLogged(userData);
    const aside = readdirSync(userData).filter((name) =>
      name.startsWith("workspace-before-restore-"),
    );
    assert.equal(aside.length, 1);
    assert.deepEqual(await companies(folder), ["Orchard Lane"]);
    assert.deepEqual(await companies(join(userData, aside[0] ?? "")), [
      "Alder Works",
      "Orchard Lane",
    ]);
  });
}

void test("the app never came to the front while the tests ran", neverInFront);
