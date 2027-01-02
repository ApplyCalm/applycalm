// The browser's profiles as a person uses them (ARCHITECTURE §4.1): one site signed in with one
// account in the first profile and with none in another, the pick in the browser pane, and Remove.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts browser-profiles
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { isolated } from "../../src/renderer/format.ts";
import { startFormServer } from "../forms/server.ts";
import {
  LIMIT,
  openSettings,
  type RunningApp,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { appWith, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, JOB, shownId, toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import {
  addDialog,
  mark,
  newWorkspace,
  opens,
  picks,
  profileGroup,
  profileOf,
  rowOf,
} from "./profile-steps.ts";

const WINDOWS = process.platform === "win32";
const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/pictures/browser-profiles");
mkdirSync(shots, { recursive: true });

const ACCOUNT = forms.pageUrl("account");
const PAGES = { link: forms.pageUrl("employer"), form: forms.pageUrl("greenhouse") };
const FIRST_TURN = { calls: firstTurnCalls(PAGES.form) };
const TURNS = [IMPORT_TURN, FIRST_TURN, FIT_TURN, FIRST_TURN, FIT_TURN];

/** The site's page in the tab, as the DevTools connection sees it. */
function sitePage(app: RunningApp, address: string): Page {
  const pages = app.page
    .context()
    .browser()
    ?.contexts()
    .flatMap((context) => context.pages())
    .filter((page) => page.url() === address);
  const [page] = pages ?? [];
  if (page === undefined || pages?.length !== 1) throw new Error("Not one tab shows the page");
  return page;
}

interface Run {
  readonly app: RunningApp & { readonly userData: string };
  readonly say: Say;
  /** What the person calls the second profile. */
  readonly name: string;
  readonly shot: (part: string) => Promise<unknown>;
}

/** Adds a profile called `name` in Settings, which first refuses the first one's own word. */
async function adds({ app: { page }, say, name, shot }: Run) {
  const { dialog, field } = await addDialog(page, say);
  // In either language, as the person can change the app's.
  for (const language of ["en", "ar"] as const) {
    await field.fill(messagesOf(language)("settings.profiles.first"));
    await shown(dialog.getByText(say("settings.profiles.taken")));
  }
  await field.fill(name);
  await shown(dialog.getByText(say("settings.profiles.taken")), { state: "detached" });
  await shot("add");
  await field.press("Enter");
  await shown(rowOf(page, name));
}

const signedIn = (app: RunningApp) => sitePage(app, ACCOUNT).locator("#state").textContent();

/** Signs in to the site in the first profile, then adds the second and opens the site there. */
async function toSecond({ app, say, name, shot }: Run): Promise<void> {
  const { page } = app;
  const first = say("settings.profiles.first");
  const tab = page.getByRole("button", { name: "Orchard Lane account", exact: true }).first();
  await newWorkspace(page);
  await opens(page, say, ACCOUNT);
  await shown(tab, { timeout: STEP_MS });
  // With one profile alone, the pane says nothing of it.
  assert.equal(await page.locator("[data-part=browser-profile]").count(), 0);
  const site = sitePage(app, ACCOUNT);
  await site.evaluate(() => {
    document.cookie = "session=made-up-session; max-age=3600";
  });
  await site.reload();
  assert.equal(await signedIn(app), "Signed in");
  await adds({ app, say, name, shot });
  await shot("settings");

  await newWorkspace(page);
  await shown(mark(page, first), { timeout: STEP_MS });
  await profileGroup(page, say);
  await shot("more");
  await page.keyboard.press("Escape");
  await picks(page, say, name);
  const asks = page.getByRole("alertdialog");
  await shown(asks.getByText(say("browser.profileReloads")));
  assert.equal(await asks.getByText(say("browser.profileOthers")).count(), 0, "no other tab");
  await shot("change");
  // Cancel leaves the page where it is.
  await asks.getByRole("button", { name: say("commands.cancel"), exact: true }).click();
  await shown(mark(page, first));
  assert.equal(await signedIn(app), "Signed in");
  await picks(page, say, name);
  await asks.getByRole("button", { name: say("browser.profileYes"), exact: true }).click();
  await shown(mark(page, name), { timeout: STEP_MS });
  await shown(tab, { timeout: STEP_MS });
  assert.equal(await signedIn(app), "Signed out");
  await shot("pane");
}

/** Starts an application, which is in the profile on show, and gives its id and the profile's. */
async function startsThere({ app, say, name }: Run) {
  const { page, userData } = app;
  await toFitCard(page, say, PAGES);
  const id = shownId(page);
  const given = await profileOf(page, id);
  assert.notEqual(given, "1");
  assert.equal(await profileOf(page, null), "1", "the next new one has the default again");
  const cookies = await sitePage(app, PAGES.link).context().cookies(ACCOUNT);
  assert.deepEqual(cookies, [], "its tab is in the profile that is not signed in");
  // The person signs in there too, which Remove names.
  await sitePage(app, PAGES.link).evaluate(() => {
    document.cookie = "session=made-up-work; max-age=3600";
  });
  const told = toldTasks(userData).filter((task) => task.includes(name) || task.includes(given));
  assert.deepEqual(told, [], "its agent hears nothing of a profile");
  return { id, given };
}

/** Remove is refused while the application is at work in the profile, and deletes its files after. */
async function removes({ app, say, name, shot }: Run, of: { id: string; given: string }) {
  const { page, userData } = app;
  await openSettings(page, "browser");
  const row = rowOf(page, name);
  const press = { name: say("settings.profiles.remove"), exact: true };
  await row.getByRole("button", press).click();
  await shown(row.getByText(say("settings.profiles.inUse")));
  await shown(row.getByText(JOB.company));
  await shot("in-use");
  await page.evaluate(
    (application) => window.applycalm.moveApplication({ application, status: "archived" }),
    of.id,
  );
  await row.getByRole("button", press).click();
  const sure = page.getByRole("alertdialog");
  const next = isolated(say("settings.profiles.first"));
  await shown(sure.getByText(say("settings.profiles.removeWhat", { name: next })));
  await shown(sure.getByText(say("settings.profiles.removeSaved")));
  await shown(sure.getByText(new URL(ACCOUNT).hostname, { exact: true }));
  await shot("remove");
  const partitions = join(userData, "Partitions");
  assert.equal(existsSync(join(partitions, `applycalm-profile-${of.given}`)), true);
  await sure.getByRole("button", press).click();
  await shown(row, { state: "detached", timeout: STEP_MS });
  await shown(
    page.getByRole("status").getByText(say("settings.profiles.removed", { name: isolated(name) })),
  );
  // The button pressed is gone, and the focus stays with the profiles.
  const focused = page.locator("[data-part=browser-profiles] :focus");
  assert.equal(await focused.count(), 1);
  if (!WINDOWS) assert.deepEqual(readdirSync(partitions), ["applycalm-profile-1"]);
  assert.equal(await profileOf(page, of.id), "1");
  // The tabs the agent worked in are gone, so the next application's turn opens others.
  await newWorkspace(page);
  await toFitCard(page, say, PAGES);
  assert.equal(await profileOf(page, shownId(page)), "1");
}

/**
 * On Windows the folder stays until the next start, as Chromium has files in it open. It holds
 * nothing of the sign-in meanwhile, and that start deletes it.
 */
async function goesAtNextStart(userData: string) {
  const partitions = join(userData, "Partitions");
  const left = readdirSync(partitions, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((file) => relative(partitions, file).split(sep)[0] !== "applycalm-profile-1");
  assert.deepEqual(
    left.filter((file) => readFileSync(file).includes("made-up-work")),
    [],
  );
  const again = await startApp(userData);
  await again.close();
  assert.deepEqual(readdirSync(partitions), ["applycalm-profile-1"]);
}

for (const [language, appearance, name] of [
  ["en", "light", "Quince work"],
  ["ar", "dark", "عمل السفرجل"],
] as const) {
  void test(
    `a site stays signed in in one profile and is unknown to the other (${language})`,
    LIMIT,
    async () => {
      const app = await appWith(`browser-profiles-${language}`, language, TURNS, appearance);
      const shot = (part: string) =>
        app.page.screenshot({ path: join(shots, `${part}-${language}-${appearance}.png`) });
      const run = { app, say: messagesOf(language), name, shot };
      try {
        await setPageSize(app.page, { width: 1280, height: 800 });
        await importCvs(app.page);
        await toSecond(run);
        await removes(run, await startsThere(run));
      } finally {
        await app.close();
      }
      if (WINDOWS) await goesAtNextStart(app.userData);
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
