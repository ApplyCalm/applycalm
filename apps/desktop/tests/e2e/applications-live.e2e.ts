// The live Applications page on the workspace's own applications (PRD, Screens; DESIGN.md, A row
// of the Applications list). The preview's list is tested in applications.e2e.ts.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, type NewApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, startApp, STEP_MS, watchFront } from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();

async function openApplications(page: Page, name: string): Promise<void> {
  await setPageSize(page, { width: 1280, height: 800 });
  await page.locator("[data-part=sidebar]").getByRole("link", { name }).click();
  await page.locator('[data-screen="applications"]').waitFor({ timeout: STEP_MS });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, with no application yet the page says what one is, and Add job starts one`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`applications-empty-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        await openApplications(app.page, say("frame.applications"));
        await app.page
          .getByText(say("applications.none"), { exact: true })
          .waitFor({ timeout: STEP_MS });
        await app.page.getByRole("button", { name: say("applications.addJob") }).click();
        await app.page.locator('[data-screen="workspace"]').waitFor({ timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );
}

// Made-up data only (AGENTS.md, rule 8).
const KESTREL: NewApplication = {
  company: "Kestrel Maps",
  roleTitle: "Frontend Engineer, Maps",
  location: "Remote",
  sourceUrl: "https://jobs.example.com/kestrel-maps/frontend",
  status: "needs_you",
};
const UNREAD: NewApplication = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: "https://jobs.example.com/orchard-lane/support",
  status: "inbox",
};

/** Each group's heading, and each row's role and company, in the order the page shows them. */
function listed(): string[] {
  return [...document.querySelectorAll("main h2, main li")].map((part) =>
    part.tagName === "H2"
      ? `# ${[...part.querySelectorAll(":scope > span")].map((s) => s.textContent).join(" ")}`
      : (part.querySelector("[data-role]")?.textContent ?? ""),
  );
}

void test(
  "the page lists the kept applications by status, a row at work opens the Workspace, and any other its record",
  LIMIT,
  async () => {
    const folder = freshFolder("applications-rows");
    // The app's own workspace folder, which it makes on its first start.
    const workspace = join(folder, "workspace");
    mkdirSync(workspace);
    await Effect.runPromise(
      Effect.provide(
        Effect.all([addApplication(KESTREL), addApplication(UNREAD)]),
        storageLayer(workspace),
      ),
    );
    const app = await startApp(folder, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      await openApplications(app.page, say("frame.applications"));
      await app.page.locator("main li").nth(1).waitFor({ timeout: STEP_MS });
      assert.deepEqual(await app.page.evaluate(listed), [
        "# Needs you 1",
        "Frontend Engineer, Maps",
        "# Inbox 1",
        say("start.newApplication"),
      ]);
      // A row the agent works on opens the Workspace, and any other its record (Questions 16).
      await app.page
        .locator("main")
        .getByRole("link", { name: /Frontend Engineer, Maps/ })
        .click();
      await app.page
        .locator("[data-part=agent] h1")
        .filter({ hasText: "Frontend Engineer, Maps" })
        .waitFor({ timeout: STEP_MS });
      await openApplications(app.page, say("frame.applications"));
      await app.page
        .locator("main")
        .getByRole("link", { name: say("start.newApplication") })
        .click();
      const record = app.page.locator('section[data-part="record"]');
      await record
        .getByRole("heading", { name: say("start.newApplication") })
        .waitFor({ timeout: STEP_MS });
      assert.deepEqual(await record.locator("ol li span:last-child").allTextContents(), [
        say("record.saved"),
      ]);
      assert.equal(await record.getByText(say("record.job"), { exact: true }).count(), 0);
      await app.page
        .locator('main a[aria-current="true"]')
        .filter({ hasText: say("start.newApplication") })
        .waitFor();
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
