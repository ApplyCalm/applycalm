// The frame of a first run, before the person has an application or a profile.
import assert from "node:assert/strict";
import { chmodSync, statSync } from "node:fs";
import { test } from "node:test";
import { freshFolder, LIMIT, openScreen, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { keptMode } from "../../../../packages/core/tests/kept-mode.ts";

const neverInFront = watchFront();
const WORDS = {
  en: {
    you: "You",
    nothing: "Nothing in progress",
    noAnswers: "No saved answers yet",
    settings: "Settings",
    language: "Language",
  },
  ar: {
    you: "أنت",
    nothing: "لا شيء قيد العمل",
    noAnswers: "لا توجد إجابات محفوظة بعد",
    settings: "الإعدادات",
    language: "اللغة",
  },
} as const;

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a first run shows nothing in progress and no name`,
    LIMIT,
    async () => {
      const words = WORDS[language];
      const app = await startApp(freshFolder(`first-run-${language}`), {
        language,
        appearance: "light",
      });
      try {
        await setPageSize(app.page, { width: 1280, height: 800 });
        await openScreen(app.page, "first");
        const sidebar = app.page.locator("[data-part=sidebar]");
        assert.equal(await sidebar.locator("a[href^='#preview/workspace/']").count(), 0);
        // The frame's links stay in the first run, where nothing made up is shown.
        const links = await sidebar
          .locator("a[href^='#']")
          .evaluateAll((all) => all.map((link) => link.getAttribute("href") ?? ""));
        assert.ok(links.length > 0, "the sidebar has no links");
        for (const link of links) assert.match(link, /^#preview\/first\//, link);
        assert.match((await sidebar.textContent()) ?? "", new RegExp(words.nothing));
        assert.equal(
          (await sidebar.locator("[data-part=person]").textContent())?.trim(),
          words.you,
        );
        await openScreen(app.page, "first/answers");
        await shown(app.page.getByText(words.noAnswers, { exact: true }));
        // Settings opens as a window over the first run's page, and General holds the language.
        await openScreen(app.page, "first/settings/general");
        await shown(app.page.getByRole("dialog", { name: words.settings }));
        assert.equal(await app.page.getByRole("radiogroup", { name: words.language }).count(), 1);
      } finally {
        await app.close();
      }
    },
  );
}

// The data folder holds the settings, the tab's sign-ins and the runs beside the workspace.
void test("the app makes its data folder the person's alone as it starts", LIMIT, async () => {
  const folder = freshFolder("first-run-private");
  chmodSync(folder, 0o755);
  const app = await startApp(folder, { language: "en", appearance: "light" });
  try {
    await setPageSize(app.page, { width: 1280, height: 800 });
    await openScreen(app.page, "first");
    assert.equal(statSync(folder).mode & 0o777, keptMode(0o700));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
