// The browser's profiles as a person uses them (ARCHITECTURE §4.1): one site signed in with one
// account in the first profile and with none in another, the pick in the browser pane, and Remove.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts browser-profiles
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  LIMIT,
  openSettings,
  type RunningApp,
  setPageSize,
  shown,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { appWith, FIT_TURN, IMPORT_TURN, importCvs, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, JOB, shownId, toldTasks } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "pictures",
  "browser-profiles",
);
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

async function opens(page: Page, say: Say, address: string): Promise<void> {
  const field = page.getByRole("textbox", { name: say("browser.address") });
  await field.fill(address);
  await field.press("Enter");
}

/** The person's pick of the profile called `name` in the pane's More menu. */
async function picks(page: Page, say: Say, name: string): Promise<void> {
  await page.getByRole("combobox", { name: say("browser.more"), exact: true }).click();
  const group = page.getByRole("group", { name: say("browser.profile"), exact: true });
  await group.getByRole("option", { name, exact: true }).click();
}

const mark = (page: Page, name: string) =>
  page.locator("[data-part=browser-profile]").getByText(name, { exact: true });

const rowOf = (page: Page, name: string) =>
  page.locator("[data-part=browser-profile]").filter({
    has: page.getByRole("heading", { name, exact: true }),
  });

/** Adds a profile called `name` in Settings, which first refuses the name `taken`. */
async function adds(page: Page, say: Say, { name, taken }: { name: string; taken: string }) {
  await openSettings(page, "browser");
  const add = page.getByRole("button", { name: say("settings.profiles.add"), exact: true });
  await add.click();
  const dialog = page.getByRole("dialog");
  const field = dialog.getByRole("textbox", { name: say("settings.profiles.name") });
  await field.fill(taken);
  await shown(dialog.getByText(say("settings.profiles.taken")));
  await field.fill(name);
  await field.press("Enter");
  await shown(rowOf(page, name));
}

interface Run {
  readonly app: RunningApp & { readonly userData: string };
  readonly say: Say;
  /** What the person calls the second profile. */
  readonly name: string;
  readonly shot: (part: string) => Promise<unknown>;
}

const newWorkspace = (page: Page) => page.goto("applycalm://app/index.html#workspace/new");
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
  await adds(page, say, { name, taken: first });
  await shot("settings");

  await newWorkspace(page);
  await shown(mark(page, first), { timeout: STEP_MS });
  await picks(page, say, name);
  const asks = page.getByRole("alertdialog");
  await shown(asks.getByText(say("browser.profileReloads")));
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

const profileOf = (page: Page, application: string | null) =>
  page.evaluate((asked) => window.applycalm.getProfileOf(asked), application);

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
  await shown(sure.getByText(say("settings.profiles.removeWhat")));
  await shown(sure.getByText(new URL(ACCOUNT).hostname, { exact: true }));
  await shot("remove");
  const partitions = join(userData, "Partitions");
  assert.equal(existsSync(join(partitions, `applycalm-profile-${of.given}`)), true);
  await sure.getByRole("button", press).click();
  await shown(row, { state: "detached", timeout: STEP_MS });
  assert.deepEqual(readdirSync(partitions), ["applycalm-profile-1"]);
  assert.equal(await profileOf(page, of.id), "1");
  // The tabs the agent worked in are gone, so the next application's turn opens others.
  await newWorkspace(page);
  await toFitCard(page, say, PAGES);
  assert.equal(await profileOf(page, shownId(page)), "1");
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
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
