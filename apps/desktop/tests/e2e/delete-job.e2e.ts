// Deleting an application from its record and, while its turn works, from its row in the sidebar
// (T3_FEATURES §2). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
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
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { browserBar } from "./fill-steps.ts";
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

/** A kept application with one file, which the test deletes from its record. */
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
  const turn = { calls: firstTurnCalls(forms.pageUrl("greenhouse")).slice(0, 3), waits: true };
  writeFileSync(fakeHarnessFile(folder), `${JSON.stringify({ turns: [turn] })}\n`);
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

async function whileItWorks(page: Page, say: Say) {
  const row = page.locator("[data-part=sidebar]").getByRole("link", { name: JOB.role });
  await shown(row);
  const address = browserBar(page).getByRole("textbox", { name: say("browser.address") });
  assert.notEqual(await address.inputValue(), "");
  const ask = async () => {
    await row.click({ button: "right" });
    const option = page.getByRole("option", { name: say("commands.delete"), exact: true });
    await option.click();
  };
  await confirms(page, say, ask, JOB.role);
  await shown(row, { state: "detached" });
  await page.evaluate(() => {
    location.hash = "#workspace";
  });
  await shown(address);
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
    let working = "";
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await fromRecord(page, say, seeded, join(shots, `${language}.png`));
      assert.equal(existsSync(attachments(folder, seeded)), false);
      await page.evaluate(() => {
        location.hash = "#workspace";
      });
      await send(page, say, LINK);
      await shown(page.getByRole("heading", { name: JOB.role }), { timeout: STEP_MS });
      working = shownId(page);
      // The number of the deleted one is never given again, as a copied link may name it.
      assert.notEqual(working, seeded);
      await whileItWorks(page, say);
      assert.deepEqual(await kept(page), []);
    } finally {
      await app.close();
    }
    const workspace = join(folder, "workspace");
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
