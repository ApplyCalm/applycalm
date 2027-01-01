import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { addApplication } from "@applycalm/core/applications";
import { DATABASE_FILE, storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { freshFolder, LIMIT, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { drag, edge, middle, out, wide, widthOf } from "./frame-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();

void test(`in ar, the field grows with a wide sidebar`, LIMIT, async () => {
  const app = await startApp(freshFolder(`wide-search-ar`), {
    language: "ar",
    appearance: "light",
  });
  try {
    const { page } = app;
    await setPageSize(page, { width: 1440, height: 800 });
    const field = page.locator("[data-part=sidebar-dock]").getByRole("searchbox");
    await shown(field);
    const before = await widthOf(field);
    await drag(page, await middle(edge(page)), out("ar", 240));
    await wide(page, "sidebar-dock", 488);
    assert.equal(await widthOf(field), before + 240);
    await page.screenshot({
      path: fileURLToPath(new URL(`../../dist/e2e/sidebar-search/ar-wide.png`, import.meta.url)),
    });
  } finally {
    await app.close();
  }
});

for (const focus of ["Clear", "composition", "keyCode 229"]) {
  void test(
    `Escape in the overlay search stays in the sidebar during ${focus}`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`escape-search-${focus}`), {
        language: "ar",
        appearance: "dark",
      });
      try {
        const { page } = app;
        const say = messagesOf("ar");
        await setPageSize(page, { width: 960, height: 640 });
        await page.locator("[data-part=sidebar-button]").click();
        const sidebar = page.locator("[data-overlay] [data-part=sidebar]");
        const field = sidebar.getByRole("searchbox");
        await shown(field);
        await field.fill("حديقة");
        const clear = sidebar.getByRole("button", { name: say("frame.clearSearch") });
        await shown(clear);
        if (focus === "Clear") {
          await field.press("Tab");
          assert.equal(await clear.evaluate((button) => button === document.activeElement), true);
          await page.keyboard.press("Escape");
        } else {
          await field.dispatchEvent("keydown", {
            key: "Escape",
            bubbles: true,
            cancelable: true,
            isComposing: focus === "composition",
            keyCode: focus === "keyCode 229" ? 229 : 27,
          });
        }
        await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
        assert.equal(await sidebar.count(), 1);
        assert.equal(await field.inputValue(), focus === "Clear" ? "" : "حديقة");
        assert.equal(await field.evaluate((input) => input === document.activeElement), true);
      } finally {
        await app.close();
      }
    },
  );
}

void test("the sidebar field displays only the text the search accepts", LIMIT, async () => {
  const app = await startApp(freshFolder("long-search"), { language: "en", appearance: "light" });
  try {
    const field = app.page.locator("[data-part=sidebar-dock]").getByRole("searchbox");
    await shown(field);
    await field.focus();
    const url = "https://example.test/" + "x".repeat(200);
    await app.page.keyboard.insertText(url);
    assert.equal(await field.inputValue(), url.slice(0, 200));
  } finally {
    await app.close();
  }
});

void test("editing a query after a list failure reads the list again", LIMIT, async () => {
  const folder = freshFolder("search-recovery");
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  // One in the archive has no row of its own, so its row can only come from the search.
  const added = addApplication({
    company: "Kestrel Press",
    roleTitle: "Map Editor",
    location: null,
    sourceUrl: "https://example.com/map-editor",
    status: "archived",
  });
  await Effect.runPromise(Effect.provide(added, storageLayer(workspace)));
  const app = await startApp(folder, { language: "en", appearance: "light" });
  try {
    const { page } = app;
    const sidebar = page.locator("[data-part=sidebar-dock]");
    const field = sidebar.getByRole("searchbox");
    const say = messagesOf("en");
    await shown(field);
    // Only the list reads this column. The search can still return its matching ids.
    const db = new DatabaseSync(join(workspace, DATABASE_FILE));
    try {
      db.exec("ALTER TABLE applications RENAME COLUMN posting_state TO unavailable");
      await field.fill("orchard");
      await shown(sidebar.getByRole("alert").filter({ hasText: say("applications.searchFailed") }));
      db.exec("ALTER TABLE applications RENAME COLUMN unavailable TO posting_state");
      await field.fill("kestrel");
      await shown(sidebar.locator("[data-role]").getByText("Map Editor"), { timeout: 5000 });
      assert.equal(await sidebar.getByRole("alert").count(), 0);
    } finally {
      db.close();
    }
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
