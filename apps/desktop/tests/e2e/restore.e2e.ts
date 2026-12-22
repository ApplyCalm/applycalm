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
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { addApplication, listApplications, recordJob } from "@applycalm/core/applications";
import { append, changeStatus, startRun } from "@applycalm/core/runs";
import { backupDatabase, storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { chromium, type Page } from "playwright-core";
import { ENCRYPTED_MARK } from "../../src/main/kept-sign-ins.ts";
import { exportWorkspace, stampedAt } from "../../src/main/workspace-export.ts";
import { count, dayAndClock } from "../../src/renderer/format.ts";
import { appearIn } from "./appear.ts";
import {
  assertNoErrorsLogged,
  exitCodeOf,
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

const at = "2026-12-20T09:00:00.000Z";
/** A tailored CV the person approved, whose saved files the export will lack. */
const APPROVED = [
  { kind: "tailor", cv: 1, patches: [], at },
  { kind: "tailorApproved", kept: [], file: "resume.pdf", at },
] as const;

/** Adds a job with an approved CV to the workspace in `folder`. */
const withApproval = (folder: string) =>
  Effect.gen(function* () {
    const id = yield* addApplication(kept("Orchard Lane"));
    const job = {
      company: "Orchard Lane",
      role: "Support Engineer",
      description: "A posting.",
      language: "en",
    };
    yield* recordJob(folder, id, job);
    yield* append(yield* startRun(id, "codex"), APPROVED);
    yield* changeStatus(id, "in_progress", ["inbox"]);
  });

type Places = readonly (readonly [string, string])[];

/** Runs in the page: draws each path in the dialog under the other name `places` gives it. */
function renamed(places: Places) {
  for (const path of document.querySelectorAll<HTMLElement>("[role=alertdialog] span[dir=ltr]"))
    for (const [from, to] of places) {
      const folder = path.querySelector("bdi");
      if (folder === null || !path.textContent.startsWith(from)) continue;
      const parts = path.textContent.replace(from, to).split(/(?<=\/)/u);
      const last = parts.pop() ?? "";
      const drawn = path.cloneNode(false);
      for (const part of parts)
        drawn.appendChild(folder.cloneNode(false)).appendChild(document.createTextNode(part));
      drawn.appendChild(document.createTextNode(last));
      path.before(drawn);
      path.hidden = true;
      break;
    }
}

/** Runs in the page: takes the drawn names away again. */
function namedAgain() {
  for (const path of document.querySelectorAll<HTMLElement>("[role=alertdialog] span[hidden]")) {
    path.previousSibling?.remove();
    path.hidden = false;
  }
}

/**
 * Shows made-up places in the dialog while its picture is taken, as this computer's own name the
 * person at it (AGENTS.md, rule 8). The words around them stay as the app wrote them.
 */
async function pictured(page: Page, file: string, places: Places) {
  await page.evaluate(renamed, places);
  await page.screenshot({ path: join(shots, file) });
  await page.evaluate(namedAgain);
}

/** A workspace with one job, its export, and a job added since. */
async function madeUp(language: "en" | "ar") {
  const userData = freshFolder(`restore-${language}`);
  const folder = join(userData, "workspace");
  mkdirSync(folder);
  await inWorkspace(folder, withApproval(folder));
  const copy = await exportWorkspace(folder, freshFolder(`restore-copies-${language}`), {
    backupDb: (target) => inWorkspace(folder, backupDatabase(target)),
  });
  await inWorkspace(folder, addApplication(kept("Alder Works")));
  return { userData, folder, copy };
}

/** Finds the exported job, and no later one, in the app that started itself again. */
async function showsRestored(userData: string, port: string | undefined, language: "en" | "ar") {
  const { page, close } = await startedAgain(userData, port);
  try {
    await page.evaluate(() => {
      location.hash = "applications";
    });
    const row = page.getByText("Orchard Lane").first();
    await shown(row, { timeout: STEP_MS });
    assert.equal(await page.getByText("Alder Works").count(), 0);
    // The application opens without the CV files its copy lacked, and its feed says so.
    await row.click();
    await shown(page.getByText(messagesOf(language)("run.ended.savedCvGone")), {
      timeout: STEP_MS,
    });
    await page.screenshot({ path: join(shots, `${language}-cv-gone.png`) });
  } finally {
    await close();
  }
}

/** The dialog says which copy it is, what changes, what is kept and which files are missing. */
async function readsWhatHappens(page: Page, copy: string, language: "en" | "ar") {
  const say = messagesOf(language);
  const asks = page.getByRole("alertdialog", { name: say("settings.data.restoreAsk") });
  await shown(asks.getByText(copy, { exact: true }));
  await shown(asks.getByText(/workspace-before-restore-\d{8}-\d{6}$/));
  await shown(asks.getByText(say("settings.data.restoreReplaces")));
  const made = stampedAt(copy);
  assert.ok(made !== undefined);
  const when = dayAndClock(made, language);
  await shown(asks.getByText(say("settings.data.restoreMade", { when })));
  // Settings is a dialog too, and the page behind this one is dimmed all the same.
  await shown(page.locator("[data-part=confirm-shade]"));
  await shown(asks.getByText(say("settings.data.restoreMissing", { missing: count(2, language) })));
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
      await readsWhatHappens(page, copy, language);
      const places = [
        [dirname(copy), "/Users/sample/Documents"],
        [userData, "/Users/sample/Library/Application Support/ApplyCalm"],
      ] as const;
      for (const appearance of ["light", "dark"] as const) {
        await appearIn(page, appearance);
        await shown(asks);
        await pictured(page, `${language}-${appearance}.png`, places);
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
      await showsRestored(userData, port, language);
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

const ASIDE = "workspace-before-restore-20261222-101530";
const FAILED = "workspace-restore-failed-20261222-101530";

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a start says that it went back from a restored workspace`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`restore-undone-${language}`);
      const folder = join(userData, "workspace");
      for (const [place, company] of [
        [folder, "Orchard Lane"],
        [join(userData, ASIDE), "Alder Works"],
      ] as const) {
        mkdirSync(place);
        await inWorkspace(place, addApplication(kept(company)));
      }
      // As the start before this one left it, cut off before it got through the restored workspace.
      writeFileSync(join(userData, "workspace-restore-tried"), ASIDE);
      const app = await startApp(userData, { language, appearance: "light" });
      try {
        const { page } = app;
        await page.evaluate(() => {
          location.hash = "applications";
        });
        const notice = page.locator("[data-part=error-notice]");
        await shown(notice.getByText(say("errors.restoreUndone")), { timeout: STEP_MS });
        await shown(page.getByText("Alder Works").first(), { timeout: STEP_MS });
        assert.equal(await page.getByText("Orchard Lane").count(), 0);
        const log = notice.locator("bdi");
        assert.equal(await log.textContent(), join(userData, "logs", "errors.log"));
        await log.evaluate((line) => {
          line.textContent = "/Users/sample/Library/Application Support/ApplyCalm/logs/errors.log";
        });
        await page.screenshot({ path: join(shots, `${language}-undone.png`) });
        await notice.getByRole("button", { name: say("errors.dismiss") }).click();
        await shownWhen(page, () => document.querySelector("[data-part=error-notice]") === null);
        // The app logs this one entry, and the close fails on any other.
        const said = join(userData, "expected.log");
        renameSync(join(userData, "logs", "errors.log"), said);
        const entries = readFileSync(said, "utf8");
        assert.equal(entries.match(/^\S+Z \w+$/gm)?.length, 1);
        assert.ok(entries.includes(join(userData, FAILED)));
      } finally {
        await app.close();
      }
      assert.deepEqual(await companies(folder), ["Alder Works"]);
      const failed = join(userData, FAILED);
      assert.deepEqual(await companies(failed), ["Orchard Lane"]);
    },
  );
}

for (const { when, other, tried } of [
  { when: "waits", other: "workspace-restoring-20261222-101530", tried: false },
  { when: "did not work out", other: ASIDE, tried: true },
])
  void test(
    `a start that is refused changes nothing of a restore that ${when}`,
    LIMIT,
    async () => {
      const userData = freshFolder(`restore-refused-${tried ? "tried" : "waits"}`);
      const places = { workspace: "Alder Works", [other]: "Orchard Lane" };
      for (const [name, company] of Object.entries(places)) {
        mkdirSync(join(userData, name));
        await inWorkspace(join(userData, name), addApplication(kept(company)));
      }
      if (tried) writeFileSync(join(userData, "workspace-restore-tried"), other);
      // A signed build used this folder, so the tests' unsigned one stops (kept-sign-ins.ts).
      writeFileSync(join(userData, ENCRYPTED_MARK), "");
      const ofWorkspaces = () =>
        readdirSync(userData).filter((name) => name.startsWith("workspace"));
      const before = ofWorkspaces();
      assert.equal(await exitCodeOf(userData), 1);
      const log = readFileSync(join(userData, "logs", "errors.log"), "utf8");
      assert.match(log, /A signed build encrypted the sign-ins/);
      assert.deepEqual(ofWorkspaces(), before);
      for (const [name, company] of Object.entries(places))
        assert.deepEqual(await companies(join(userData, name)), [company]);
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
