// Deleting an application from its record and, while its turn works, from its row in the sidebar
// (T3_FEATURES §2). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { DATABASE_FILE, storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  assertNoErrorsLogged,
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  shownAt,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
  type RunningApp,
} from "./app.ts";
import { browserBar, tabPage } from "./fill-steps.ts";
import { firstTurnCalls, JOB, send, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());

const shots = join(import.meta.dirname, "../../dist/e2e/delete-job");
mkdirSync(shots, { recursive: true });
const LINK = forms.pageUrl("employer");
const KEPT = "Seed Librarian";
const attachments = (folder: string, id: string) => join(folder, "workspace", "attachments", id);

/**
 * A kept application with one file, which the test deletes from its record. The app closed in the
 * middle of an earlier delete of it, so its file still waits aside.
 */
async function seed(folder: string): Promise<string> {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const kept = addApplication({
    company: "Kestrel Library",
    roleTitle: KEPT,
    location: null,
    sourceUrl: "http://127.0.0.1:1/seed",
    status: "applied",
  });
  const id = String(await Effect.runPromise(Effect.provide(kept, storageLayer(workspace))));
  mkdirSync(attachments(folder, id), { recursive: true });
  writeFileSync(join(attachments(folder, id), "note.txt"), "A made-up note.");
  const aside = join(workspace, "downloading", `deleted-${id}`);
  mkdirSync(aside, { recursive: true });
  renameSync(attachments(folder, id), join(aside, "0"));
  const turn = { calls: firstTurnCalls(forms.pageUrl("greenhouse")).slice(0, 3), waits: true };
  writeFileSync(
    fakeHarnessFile(folder),
    `${JSON.stringify({ turns: [turn, turn, turn, turn, turn] })}\n`,
  );
  return id;
}

const kept = (page: Page) => page.evaluate(() => window.applycalm.listApplications());

/** Reads the question, keeps the application once, then deletes it. */
async function confirms(page: Page, say: Say, ask: () => Promise<void>, name: string) {
  const question = page.getByRole("alertdialog");
  await ask();
  await shown(question.getByText(name, { exact: true }));
  await shown(question.getByText(say("commands.deleteGoes")));
  await shown(question.getByText(say("commands.deleteStays")));
  await shown(question.getByText(say("remove.final"), { exact: true }));
  const before = (await kept(page)).length;
  await question.getByRole("button", { name: say("commands.cancel") }).click();
  await shown(question, { state: "hidden" });
  assert.equal((await kept(page)).length, before);
  await ask();
  await shown(question);
  await question.getByRole("button", { name: say("commands.delete"), exact: true }).click();
  await shown(question, { state: "hidden" });
  await shownWhen(page, () => location.hash === "#applications", {}, { timeout: STEP_MS });
}

async function fromRecord(page: Page, say: Say, id: string, picture: string) {
  await page.evaluate((key) => {
    location.hash = `#applications/${key}`;
  }, id);
  const record = page.locator("[data-part=record]");
  await shown(record.getByRole("heading", { name: KEPT }));
  const press = record.getByRole("button", { name: say("commands.delete"), exact: true });
  const ask = async () => {
    await press.click();
    await shown(page.getByRole("alertdialog"));
    await page.screenshot({ path: picture });
  };
  await confirms(page, say, ask, KEPT);
  await shown(record, { state: "detached" });
}

const addressOf = (page: Page, say: Say) =>
  browserBar(page).getByRole("textbox", { name: say("browser.address") });

/** Opens a new application on LINK, whose turn then waits, and answers its number. */
async function begin(page: Page, say: Say): Promise<string> {
  await page.evaluate(() => {
    location.hash = "#workspace";
  });
  await send(page, say, LINK);
  await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
  assert.notEqual(await addressOf(page, say).inputValue(), "");
  return shownId(page);
}

/** Deletes the application by its row's menu, and goes back to the Workspace. */
async function fromRow(page: Page, say: Say) {
  const row = page.locator("[data-part=sidebar]").getByRole("link", { name: JOB.role });
  await shown(row);
  const ask = async () => {
    await row.click({ button: "right" });
    const option = page.getByRole("option", { name: say("commands.deleteAsk"), exact: true });
    await option.click();
  };
  await confirms(page, say, ask, JOB.role);
  await shown(row, { state: "detached" });
  await page.evaluate(() => {
    location.hash = "#workspace";
  });
  await shown(addressOf(page, say));
}

/** Waits until the browser shows its first page again, with nothing to go back to. */
async function untilEmpty(page: Page, say: Say) {
  await shownWhen(
    page,
    ({ label }) =>
      document.querySelector<HTMLInputElement>(`input[aria-label="${String(label)}"]`)?.value ===
      "",
    { label: say("browser.address") },
    { timeout: STEP_MS },
  );
  const back = browserBar(page).getByRole("button", { name: say("browser.back"), exact: true });
  assert.equal(await back.isDisabled(), true);
}

/** Opens `address` in the tab, as the person does from the browser bar, and answers its page. */
async function opensInBar(app: RunningApp, say: Say, address: string) {
  const { page } = app;
  const before = tabPage(app, await addressOf(page, say).inputValue());
  await addressOf(page, say).fill(address);
  await addressOf(page, say).press("Enter");
  await shownAt(before, address, { timeout: STEP_MS });
  return before;
}

/** The form went on to a page of its own, where the person typed, and the delete empties it. */
async function closesItsNextPage(app: RunningApp, say: Say) {
  const { page } = app;
  await begin(page, say);
  const next = `${forms.pageUrl("person-fields")}?step=review`;
  const employer = tabPage(app, LINK);
  await employer.evaluate((address) => location.assign(address), next);
  await shownAt(employer, next, { timeout: STEP_MS });
  await employer.locator("#first").fill("Wren");
  await fromRow(page, say);
  await untilEmpty(page, say);
}

/** The person took the tab to a page of their own and typed there, which stays as it is. */
async function keepsTheirPage(app: RunningApp, say: Say) {
  const { page } = app;
  await begin(page, say);
  const theirs = await opensInBar(app, say, forms.pageUrl("person-fields"));
  const field = theirs.locator("#first");
  await field.fill("Wren");
  await fromRow(page, say);
  assert.equal(await field.inputValue(), "Wren");
}

/**
 * An archived application lets go of the tab, which still shows its job, or `theirs`, a page the
 * person opened there since.
 */
async function archivedOne(app: RunningApp, say: Say, theirs?: string) {
  const { page } = app;
  const id = await begin(page, say);
  await page.evaluate(
    (application) => window.applycalm.moveApplication({ application, status: "archived" }),
    id,
  );
  if (theirs !== undefined) await opensInBar(app, say, theirs);
  await page.evaluate((key) => {
    location.hash = `#applications/${key}`;
  }, id);
  const record = page.locator("[data-part=record]");
  const press = record.getByRole("button", { name: say("commands.delete"), exact: true });
  await confirms(page, say, () => press.click(), JOB.role);
  await page.evaluate(() => {
    location.hash = "#workspace";
  });
  if (theirs === undefined) return untilEmpty(page, say);
  // Another opening of the same list is not this job's, though they share a path.
  await shown(addressOf(page, say));
  assert.equal(tabPage(app, theirs).url(), theirs);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`a deleted application leaves nothing behind in ${language}`, LIMIT, async () => {
    const folder = freshFolder(`delete-job-${language}`);
    const seeded = await seed(folder);
    const say = messagesOf(language);
    const app = await startApp(folder, { language, appearance });
    const { page } = app;
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      assert.equal(existsSync(join(attachments(folder, seeded), "note.txt")), true);
      await fromRecord(page, say, seeded, join(shots, `${language}.png`));
      assert.equal(existsSync(attachments(folder, seeded)), false);
      // The number of the deleted one is never given again, as a copied link may name it.
      assert.notEqual(await begin(page, say), seeded);
      await fromRow(page, say);
      await untilEmpty(page, say);
      await keepsTheirPage(app, say);
      await closesItsNextPage(app, say);
      await archivedOne(app, say);
      await archivedOne(app, say, `${LINK}?opening=oak`);
      assert.deepEqual(await kept(page), []);
    } finally {
      await app.close();
    }
    const workspace = join(folder, "workspace");
    // Before the test opens the database, which would tidy up after the app.
    const naming = readdirSync(workspace)
      .filter((name) => name.startsWith(DATABASE_FILE))
      .filter((name) => readFileSync(join(workspace, name)).includes(LINK));
    assert.deepEqual(naming, []);
    const left = await Effect.runPromise(Effect.provide(listApplications, storageLayer(workspace)));
    assert.deepEqual(left, []);
    const files = readdirSync(workspace, { recursive: true, encoding: "utf8" });
    assert.deepEqual(
      files.filter((file) => /deleted-|^(attachments|applications)[/\\]./u.test(file)),
      [],
    );
    assertNoErrorsLogged(folder);
  });

void test("the app never came to the front while the tests ran", neverInFront);
