// The Settings window, as T3 Code's: it opens over the page it was opened from, and Close, Escape
// and a press beside it go back to that page. A dialog inside it closes alone on one Escape, and
// the next Escape closes the window. In English and Arabic. The page behind keeps its own saves
// and leaves its keys alone. The preview's Advanced saves nothing of the person's.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts settings-window
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Locator, Page } from "playwright-core";
import type { Language } from "../../src/shared/settings.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openScreen,
  openSettings,
  providerRootOf,
  shown,
  shownAt,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { firstTurnCalls, send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const ENGLISH = { language: "en", appearance: "light" } as const;
const LANGUAGES = ["en", "ar"] as const satisfies readonly Language[];

const windowOf = (page: Page, say: Say) =>
  page.getByRole("dialog", { name: say("frame.settings"), exact: true });

/** Presses the Save of `save` and opens Settings in the same task, so the save ends under it. */
const saveUnderSettings = (save: Locator) =>
  save.evaluate((button) => {
    if (!(button instanceof HTMLButtonElement)) throw new Error("Save is not a button");
    button.click();
    location.hash = "settings/general";
  });

/** Whether the element of `locator` has the keyboard's focus. */
const focused = (locator: Locator) =>
  locator.evaluate((element) => element === document.activeElement);

for (const language of LANGUAGES)
  void test(
    `in ${language}, Close, Escape and a press beside Settings go back to the page behind it`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`settings-window-${language}`), {
        language,
        appearance: "light",
      });
      try {
        const { page } = app;
        const settings = windowOf(page, say);
        const link = page.getByRole("link", { name: say("frame.settings"), exact: true });
        const open = async () => {
          await page.evaluate(() => {
            location.hash = "answers";
          });
          await shownAt(page, /#answers$/);
          await link.focus();
          await page.keyboard.press("Enter");
          await shown(settings.getByRole("heading", { name: say("settings.providers.title") }));
        };
        const closed = async () => {
          await shown(settings, { state: "hidden" });
          await shownAt(page, /#answers$/);
        };
        await open();
        await settings.getByRole("button", { name: say("settings.close") }).click();
        await closed();
        await open();
        await page.keyboard.press("Escape");
        await closed();
        // As T3 Code's, the window gives the keyboard back to what opened it.
        assert.equal(await focused(link), true);
        await open();
        const height = await page.evaluate(() => innerHeight);
        await page.mouse.click(8, height - 8);
        await closed();
      } finally {
        await app.close();
      }
    },
  );

for (const language of LANGUAGES)
  void test(
    `in ${language}, Settings opened as the app starts lies over a new application, which Close shows`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`settings-window-start-${language}`), {
        language,
        appearance: "light",
      });
      try {
        const { page } = app;
        // The query makes it a load of the page, as at the app's start, not a move inside it.
        await page.goto("applycalm://app/index.html?start#settings/general");
        const settings = windowOf(page, say);
        await shown(settings.locator("[data-section=general]"));
        assert.equal(await page.locator("h1").textContent(), say("start.newApplication"));
        await settings.getByRole("button", { name: say("settings.close") }).click();
        await shown(settings, { state: "hidden" });
        await shown(page.getByRole("heading", { level: 1, name: say("start.newApplication") }));
      } finally {
        await app.close();
      }
    },
  );

/** A dialog that opens inside Settings: the page it is on, the button that opens it, and it. */
const INSIDE = [
  ["settings/codex/accounts", "settings.providers.addAccount", "dialog", "addAccountTitle"],
  ["settings/codex/custom", "settings.providers.resetCodex", "alertdialog", "resetCodexTitle"],
] as const;

for (const language of LANGUAGES)
  void test(
    `in ${language}, one Escape closes a dialog inside Settings, and the next closes Settings`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`settings-window-inside-${language}`), {
        language,
        appearance: "light",
      });
      try {
        const { page } = app;
        const settings = windowOf(page, say);
        for (const [screen, opener, role, title] of INSIDE) {
          await openScreen(page, screen);
          const button = settings.getByRole("button", { name: say(opener) });
          await button.focus();
          await page.keyboard.press("Enter");
          const inside = page.getByRole(role, { name: say(`settings.providers.${title}`) });
          await shown(inside);
          await page.keyboard.press("Escape");
          await shown(inside, { state: "hidden" });
          assert.equal(await settings.isVisible(), true, `Escape closed Settings on ${screen}`);
          assert.equal(await focused(button), true);
          await page.keyboard.press("Escape");
          await shown(settings, { state: "hidden" });
          await shownAt(page, /#preview\/workspace\/new$/);
        }
      } finally {
        await app.close();
      }
    },
  );

void test("the preview's Advanced draws its warning when its address names it", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await startApp(freshFolder("settings-window-warning"), ENGLISH);
  try {
    const { page } = app;
    await openScreen(page, "settings/advanced/warning");
    const warning = page.locator("[data-part=own-setup-warning]");
    const confirm = warning.getByRole("button", { name: say("settings.advanced.confirm") });
    await shown(confirm);
    // A move between the two addresses, as a hash, draws each as it opens alone.
    await page.evaluate(() => {
      location.hash = "preview/settings/advanced";
    });
    await shown(page.getByRole("button", { name: say("settings.advanced.turnOn") }));
    await shown(warning, { state: "hidden" });
    await page.evaluate(() => {
      location.hash = "preview/settings/advanced/warning";
    });
    await shown(confirm);
  } finally {
    await app.close();
  }
});

void test("the preview's Advanced saves nothing when its warning is confirmed", LIMIT, async () => {
  const say = messagesOf("en");
  const app = await startApp(freshFolder("settings-window-preview-saves"), ENGLISH);
  try {
    const { page } = app;
    await openScreen(page, "settings/advanced");
    await page.getByRole("button", { name: say("settings.advanced.turnOn") }).click();
    const warning = page.locator("[data-part=own-setup-warning]");
    await warning.getByRole("button", { name: say("settings.advanced.confirm") }).click();
    await shown(warning, { state: "hidden" });
    // An empty change waits its turn behind any change the preview sent, so it reads after them.
    const kept = await page.evaluate(() => window.applycalm.changeSettings({}));
    assert.equal(kept.ownSetup ?? false, false);
  } finally {
    await app.close();
  }
});

void test(
  "under Settings, the shortcuts of the application behind it open nothing",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const userData = freshFolder("settings-window-keys");
    // The turn opens the job, then works until the app closes.
    const turns = [{ calls: firstTurnCalls(forms.pageUrl("greenhouse")).slice(0, 1), waits: true }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, ENGLISH);
    try {
      const { page } = app;
      await send(page, say, forms.pageUrl("employer"));
      const stop = page.getByRole("button", { name: say("composer.stop"), exact: true });
      await shown(stop, { timeout: STEP_MS });
      const settings = windowOf(page, say);
      await page.getByRole("link", { name: say("frame.settings"), exact: true }).click();
      await shown(settings.getByRole("heading", { name: say("settings.providers.title") }));
      // Find, the agent picker and its reasoning levels.
      for (const chord of ["ControlOrMeta+f", "ControlOrMeta+Shift+m", "ControlOrMeta+Shift+e"])
        await page.keyboard.press(chord);
      // What a key opens shows by the frame after it.
      const opened = () =>
        page.evaluate(async () => {
          await new Promise((drawn) => requestAnimationFrame(drawn));
          return document.querySelectorAll("[data-part=find], [role=menu]").length;
        });
      assert.equal(await opened(), 0);
      await settings.getByRole("button", { name: say("settings.close") }).click();
      await shown(settings, { state: "hidden" });
      assert.equal(await opened(), 0);
      // The app's own key still works over Settings, as T3 Code's new thread does.
      await page.getByRole("link", { name: say("frame.settings"), exact: true }).click();
      await shown(settings.getByRole("heading", { name: say("settings.providers.title") }));
      await page.keyboard.press("ControlOrMeta+n");
      await shownAt(page, /#workspace\/new$/);
      await shown(settings, { state: "hidden" });
    } finally {
      await app.close();
    }
  },
);

for (const language of LANGUAGES)
  void test(
    `in ${language}, a profile save that ends under Settings leaves the form, as one before it`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const app = await startApp(freshFolder(`settings-window-save-${language}`), {
        language,
        appearance: "light",
      });
      try {
        const { page } = app;
        await page.evaluate(() => {
          location.hash = "profile/contact";
        });
        const save = page.getByRole("button", { name: say("contact.save") });
        await shown(save);
        // Made-up data only (AGENTS.md, rule 8).
        await page.getByLabel(say("contact.name")).fill("Rana Example");
        await page.getByLabel(say("profile.email")).fill("rana@example.com");
        await page.getByLabel(say("profile.languages")).fill("Arabic, native");
        await saveUnderSettings(save);
        // The save's end draws My profile behind the window, which stays open over it.
        const profile = page.locator('[data-screen="profile"]').getByText("Rana Example");
        await shown(profile, { timeout: STEP_MS });
        const settings = windowOf(page, say);
        await shown(settings.locator("[data-section=general]"));
        await settings.getByRole("button", { name: say("settings.close") }).click();
        await shownAt(page, /#profile$/);
        await shown(profile);
      } finally {
        await app.close();
      }
    },
  );

/** Saves one made-up answer in the store of `userData`, before the app opens it. */
async function answerSavedBefore(userData: string): Promise<void> {
  const saving = Effect.gen(function* () {
    const named = { company: "Harbor Grid", roleTitle: "Support Engineer", location: null };
    const earlier = yield* addApplication({ ...named, sourceUrl: null, status: "archived" });
    const run = yield* startRun(earlier, "codex");
    const number = yield* askQuestion(run, { question: "When could you start?" });
    yield* endRun(run, "ended");
    yield* answerQuestion(earlier, { number, text: "From 1 March.", save: true });
  });
  const folder = join(userData, "workspace");
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  await Effect.runPromise(Effect.provide(saving, storageLayer(folder)));
}

for (const language of LANGUAGES)
  void test(
    `in ${language}, an answer's save that ends under Settings leaves its form too`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder(`settings-window-answer-${language}`);
      await answerSavedBefore(folder);
      const app = await startApp(folder, { language, appearance: "light" });
      try {
        const { page } = app;
        const [saved] = await page.evaluate(() => window.applycalm.listSavedAnswers());
        if (saved === undefined) throw new Error("The answer was not saved before the app opened");
        await page.evaluate((id) => {
          location.hash = `answers/${id}`;
        }, saved.id);
        const answer = page.getByRole("textbox", { name: say("answers.answer") });
        await shown(answer);
        await answer.fill("From 1 February.");
        await saveUnderSettings(page.getByRole("button", { name: say("answers.save") }));
        // The save's end draws the list behind the window, which stays open over it.
        const listed = page.locator("main ul > li").getByText("From 1 February.", { exact: true });
        await shown(listed, { timeout: STEP_MS });
        const settings = windowOf(page, say);
        await shown(settings.locator("[data-section=general]"));
        await settings.getByRole("button", { name: say("settings.close") }).click();
        await shownAt(page, /#answers$/);
        await shown(listed);
      } finally {
        await app.close();
      }
    },
  );

void test("a choice in Providers that could not be saved says so there", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = freshFolder("settings-window-providers-failed");
  const app = await startApp(folder, ENGLISH);
  try {
    const { page } = app;
    await openSettings(page, "providers");
    // A folder where the settings file goes, so the next save cannot replace it.
    rmSync(join(folder, "settings.json"), { force: true });
    mkdirSync(join(folder, "settings.json", "kept"), { recursive: true });
    const settings = windowOf(page, say);
    const path = settings.getByRole("textbox", { name: say("settings.providers.pathLabel") });
    await path.fill("/nonexistent/made-up/codex");
    await settings.getByRole("button", { name: say("settings.providers.savePath") }).click();
    await shown(settings.getByRole("alert").getByText(say("settings.saveFailed")));
  } finally {
    await app.close();
  }
});

// A made-up curl whose install script never ends by itself, as in install-cancel.e2e.ts.
const plantEndlessCurl = (folder: string): void => {
  const path = join(providerRootOf(folder), "bin", "curl");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, "#!/bin/sh\nwhile :; do sleep 0.05; done\n");
  chmodSync(path, 0o755);
};

void test("an install that runs keeps its Cancel when Providers shows again", LIMIT, async () => {
  const say = messagesOf("en");
  const folder = freshFolder("settings-window-install");
  plantEndlessCurl(folder);
  const app = await startApp(folder, ENGLISH);
  try {
    const { page } = app;
    await page.goto("applycalm://app/index.html#settings/claude");
    const settings = windowOf(page, say);
    const status = settings.locator("[data-part=provider-detail] [data-part=status]");
    const button = (key: string) => status.getByRole("button", { name: say(key), exact: true });
    await button("settings.providers.install").click();
    await shown(button("settings.providers.cancelInstall"));
    // By its address, as a press in the list goes, so the page is not loaded again.
    await page.evaluate(() => {
      location.hash = "settings/general";
    });
    await shown(settings.locator("[data-section=general]"));
    await page.evaluate(() => {
      location.hash = "settings/claude";
    });
    await shown(button("settings.providers.cancelInstall"));
    // The person's Cancel ends the made-up script, so nothing of the test goes on running.
    await button("settings.providers.cancelInstall").click();
    await shown(status.getByRole("status").getByText(say("settings.providers.installCancelled")));
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
