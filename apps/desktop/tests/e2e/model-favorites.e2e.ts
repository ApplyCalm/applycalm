import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { plantOpenCode } from "../../../../packages/harness-bridge/tests/opencode/installation.ts";
import { plantPi } from "../../../../packages/harness-bridge/tests/pi/installation.ts";
import { MODELS_LATER, PICKS_LATER } from "../../src/renderer/preview/data/picker.ts";
import { ACCOUNTS } from "../../src/renderer/preview/data/providers.ts";
import {
  freshFolder,
  LIMIT,
  openScreen,
  providerRootOf,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { send } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
after(neverInFront);
const shots = join(dirname(fileURLToPath(import.meta.url)), "../../dist/e2e/model-favorites");
mkdirSync(shots, { recursive: true });
const menu = (page: Page) => page.locator("[data-part=agent-popup]");
const trigger = (page: Page) => page.locator("[data-part=agent-picker]");
const model = "GPT-6.2-Lumen";
const KEY = "applycalm.model.favorites";
const activeTab = (page: Page, name: string) =>
  menu(page).getByRole("button", { name, pressed: true, exact: true });

async function browse(page: Page, say: Say) {
  const [, side] = ACCOUNTS;
  assert.ok(side);
  const picker = menu(page);
  await trigger(page).click();
  await shown(picker.getByRole("option", { name: model }));
  await picker.getByRole("button", { name: side.name, exact: true }).click();
  await shown(picker.getByRole("option", { name: model }));
  await shown(trigger(page).getByText("Work"));
  const star = picker.getByRole("button", { name: say("composer.favorite", { model }) });
  await star.click();
  await shown(picker.getByRole("button", { name: say("composer.unfavorite", { model }) }));
  await shown(trigger(page).getByText("Work"));
  await page.keyboard.press("Escape");
  await shown(picker, { state: "hidden" });
}

for (const source of ["pi", "openCode"] as const) {
  void test(
    `a saved ${source} model can take over from Codex in a live application`,
    LIMIT,
    async () => {
      const id = "openai/sample";
      const choice =
        source === "pi" ? { piModel: id } : { openCode: { source: "direct" as const, model: id } };
      const folder = freshFolder("favorite-" + source);
      const settings = { language: "en", appearance: "light", ...choice } as const;
      // Pi lists a model once its provider has a key.
      const app = await startApp(folder, settings, { OPENAI_API_KEY: "synthetic" });
      const say = messagesOf("en");
      const { page } = app;
      try {
        await send(page, say, "https://sample.example/jobs/7");
        await shown(trigger(page).filter({ hasText: id }));
        await trigger(page).click();
        const picker = menu(page);
        await picker.getByRole("button", { name: say("composer.favorite", { model: id }) }).click();
        await picker.getByRole("option", { name: say("composer.ownCodex"), exact: true }).click();
        await shown(trigger(page).filter({ hasText: say("composer.ownCodex") }));
        await page.keyboard.press("Escape");
        await shown(picker, { state: "hidden" });
        // Codex is the usual agent now, so only a tool that is here still lists its model.
        const bin = join(providerRootOf(folder), "bin");
        if (source === "openCode") plantOpenCode(bin);
        else plantPi(bin);
        writeFileSync(join(bin, "connected"), "");
        await trigger(page).click();
        await shown(activeTab(page, say("composer.favorites")));
        await picker.getByRole("option", { name: id }).click();
        await shown(trigger(page).filter({ hasText: id }));
        assert.equal(
          await page.evaluate((key) => localStorage.getItem(key), KEY),
          JSON.stringify([{ source, model: id }]),
        );
      } finally {
        await app.close();
      }
    },
  );
}

const cases = [
  ["keyboard users can reach the provider buttons from an empty search", "agent", railKeys],
  ["shortcuts wait for the full list of favourites", "agentLater", delayed],
  ["a missing model can be removed", "agent", missing],
  [
    "a second account with the same model waits for its own levels",
    "agentPicksLater",
    accountFocus,
  ],
  ["the checked account can cancel a pending switch", "agentPicksLater", reverse],
  ["changing tabs keeps the provider column still", "agent", stable],
  ["a model without levels has room for its explanation", "agent", noLevels],
  ["two picks keep the last account while the screen waits", "agentPicksLater", quickPicks],
  ["starring one of two matches keeps the highlight", "agent", highlight],
  ["unreadable favourites survive another star", "agent", unreadable],
  ["a star that cannot be saved keeps the newer list", "agent", unsaved],
  [
    "a failed catalogue read explains missing favourites and offers retry",
    "agentLater",
    failedRead,
  ],
] as const;

async function railKeys(page: Page, say: Say) {
  const picker = menu(page);
  const search = picker.getByRole("combobox");
  await shown(picker.getByRole("option", { name: model }));
  await search.press("ArrowLeft");
  const focused = picker.locator("[role=toolbar] button:focus");
  assert.equal(await focused.count(), 1);
  assert.equal(await focused.getAttribute("aria-label"), say("composer.allModels"));
  await page.keyboard.press("ArrowUp");
  assert.equal(await focused.getAttribute("aria-label"), say("composer.favorites"));
  await page.keyboard.press("ArrowRight");
  assert.equal(await search.evaluate((input) => document.activeElement === input), true);
  await search.fill("lumen");
  await page.keyboard.press("Alt+Shift+ArrowDown");
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), null);
}

async function delayed(page: Page, say: Say) {
  const picker = menu(page);
  await shown(picker.getByText(say("composer.checkingModels")));
  await page.keyboard.press("ControlOrMeta+1");
  assert.equal(await trigger(page).getByText("Work").count(), 1);
  assert.equal(await picker.getByRole("option").count(), 0);
  await page.evaluate((name) => dispatchEvent(new Event(name)), MODELS_LATER);
  await shown(picker.getByRole("option", { name: model }).first());
  await page.keyboard.press("ControlOrMeta+1");
  await shown(trigger(page).getByText(model));
  await shown(trigger(page).getByText("Work"));
}

async function unsaved(page: Page, say: Say) {
  const picker = menu(page);
  await picker.getByRole("button", { name: "Side projects", exact: true }).click();
  await shown(picker.getByRole("option", { name: model }));
  await picker.getByRole("combobox").fill("lumen");
  const stars = picker.getByRole("button", { name: say("composer.favorite", { model }) });
  await shown(stars.nth(1));
  await page.evaluate(
    ({ key, value }) => {
      localStorage.setItem(key, value);
      Storage.prototype.setItem = () => {
        throw new Error("The storage is full");
      };
    },
    { key: KEY, value: JSON.stringify([{ source: ACCOUNTS[0]?.id, model: "gpt-6.2-lumen" }]) },
  );
  // The open account comes first, and the newer list holds the other one.
  await stars.first().click();
  await shown(picker.getByRole("alert").getByText(say("composer.favoriteError")));
  const kept = picker.getByRole("button", { name: say("composer.unfavorite", { model }) });
  await shown(picker.getByRole("listbox").getByRole("button").nth(1).and(kept));
  assert.equal(await stars.count(), 1);
}

async function missing(page: Page, say: Say) {
  const picker = menu(page);
  await shown(picker.getByText(say("composer.missingFavorites")));
  const remove = picker.getByRole("button", { name: "Remove unavailable favorites" });
  assert.equal(await remove.count(), 1);
  await remove.click();
  await shown(picker.getByText(say("composer.noFavorites")));
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), KEY), "[]");
}

async function accountFocus(page: Page) {
  const picker = menu(page);
  await picker.getByRole("button", { name: "Side projects", exact: true }).click();
  await picker.getByRole("option", { name: "GPT-6.2-Astra" }).click();
  await page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );
  assert.equal(await picker.locator("[role=radio]:focus").count(), 0);
  await page.evaluate((name) => dispatchEvent(new Event(name)), PICKS_LATER);
  await shown(trigger(page).getByText("Side projects"));
  await shown(picker.locator("[data-part=agent-efforts] [role=radio]:focus"));
}

async function reverse(page: Page, say: Say) {
  const picker = menu(page);
  await picker.getByRole("button", { name: "Side projects", exact: true }).click();
  await picker.getByRole("option", { name: model }).click();
  await picker.getByRole("button", { name: say("composer.allModels") }).click();
  await picker.getByRole("option", { name: "Work", exact: true }).click();
  await page.evaluate((name) => dispatchEvent(new Event(name)), PICKS_LATER);
  await shown(picker.getByRole("combobox"));
  assert.equal(await trigger(page).getByText("Work").count(), 1);
}

async function stable(page: Page, say: Say) {
  const picker = menu(page);
  await shown(picker.getByRole("option", { name: model }));
  const rail = picker.getByRole("toolbar");
  const top = () => rail.evaluate((element) => element.getBoundingClientRect().top);
  const before = await top();
  await rail.getByRole("button", { name: say("composer.favorites") }).click();
  await shown(picker.getByText(say("composer.noFavorites")));
  assert.equal(await top(), before);
}

async function noLevels(page: Page, say: Say) {
  const picker = menu(page);
  await picker.getByRole("option", { name: "GPT-6.2-Mini" }).click();
  const note = picker.getByText(say("composer.noEffort"));
  await shown(note);
  assert.equal(
    await note.evaluate((element) => element.scrollHeight <= element.clientHeight),
    true,
  );
}

async function quickPicks(page: Page) {
  const picker = menu(page);
  await picker.getByRole("button", { name: "Side projects", exact: true }).click();
  await picker.getByRole("option", { name: model }).click();
  await picker.getByRole("button", { name: "Work", exact: true }).click();
  await picker.getByRole("option", { name: "GPT-6.2-Mini" }).click();
  await page.evaluate((name) => dispatchEvent(new Event(name)), PICKS_LATER);
  await shown(trigger(page).getByText("GPT-6.2-Mini"));
  assert.equal(await trigger(page).getByText("Work").count(), 1);
}

async function highlight(page: Page) {
  const picker = menu(page);
  await picker.getByRole("button", { name: "Side projects", exact: true }).click();
  await shown(picker.getByRole("option", { name: model }));
  const search = picker.getByRole("combobox");
  await search.fill("lumen");
  assert.equal(await picker.getByRole("option").count(), 2);
  const picked = await search.getAttribute("aria-activedescendant");
  assert.ok(picked);
  await page.keyboard.press("Alt+ArrowDown");
  await shown(picker.getByRole("listbox").getByRole("button", { pressed: true }));
  assert.equal(await search.getAttribute("aria-activedescendant"), picked);
  assert.equal(
    await page.evaluate((key) => localStorage.getItem(key), KEY),
    JSON.stringify([{ source: ACCOUNTS[1]?.id, model: "gpt-6.2-lumen" }]),
  );
  await page.keyboard.press("Enter");
  await shown(trigger(page).getByText(model));
  assert.equal(await trigger(page).getByText("Side projects").count(), 1);
}

async function unreadable(page: Page) {
  const picker = menu(page);
  await shown(picker.getByRole("alert"));
  const star = picker.getByRole("listbox").getByRole("button").first();
  assert.equal(await star.isDisabled(), true);
  assert.equal(await picker.getByRole("alert").textContent(), "Could not read favorites.");
  assert.equal(
    await page.evaluate((key) => localStorage.getItem(key), KEY),
    '[{"source":"codex","model":"old"},false]',
  );
}

async function failedRead(page: Page, say: Say) {
  const picker = menu(page);
  await picker.getByRole("button", { name: say("composer.favorites"), exact: true }).click();
  await page.evaluate(
    (name) => dispatchEvent(new CustomEvent(name, { detail: "failed" })),
    MODELS_LATER,
  );
  await shown(picker.getByRole("combobox"));
  assert.equal(await picker.getByText(say("composer.modelsFailed")).count(), 1);
  assert.equal(await picker.getByText(say("composer.noFavorites")).count(), 0);
  await picker.getByRole("button", { name: "Side projects", exact: true }).click();
  await shown(picker.getByRole("option", { name: model }));
  await picker.getByRole("button", { name: say("composer.favorites"), exact: true }).click();
  await page.evaluate((name) => dispatchEvent(new Event(name)), MODELS_LATER);
  await shown(picker.getByRole("combobox"));
  assert.equal(await picker.getByText(say("composer.modelsFailed")).count(), 1);
  const retry = picker.getByRole("button", { name: say("settings.providers.openCode.retry") });
  assert.equal(await retry.count(), 1);
  await retry.click();
  await shown(picker.getByText(say("composer.checkingModels")));
  assert.equal(await retry.count(), 0);
  await page.evaluate((name) => dispatchEvent(new Event(name)), MODELS_LATER);
  await shown(picker.getByRole("option", { name: model }));
  assert.equal(await picker.getByText(say("composer.modelsFailed")).count(), 0);
  assert.equal(await picker.locator("[role=combobox]:focus").count(), 1);
}

for (const [title, screen, run] of cases) {
  void test(title, LIMIT, async () => {
    const app = await startApp(freshFolder("model-" + run.name), {
      language: "en",
      appearance: "light",
    });
    try {
      const { page } = app;
      if (run === unreadable || run === failedRead || run === delayed || run === missing) {
        const raw =
          run === unreadable
            ? '[{"source":"codex","model":"old"},false]'
            : JSON.stringify(
                (run === delayed ? ACCOUNTS : ACCOUNTS.slice(0, 1)).map(({ id }) => ({
                  source: id,
                  model: run === missing ? "gone" : "gpt-6.2-lumen",
                })),
              );
        await page.evaluate(({ key, value }) => localStorage.setItem(key, value), {
          key: KEY,
          value: raw,
        });
      }
      await openScreen(page, "workspace/kestrel/" + screen);
      await trigger(page).click();
      await shown(menu(page).getByRole("combobox"));
      await run(page, messagesOf("en"));
    } finally {
      await app.close();
    }
  });
}

void test(
  "in ar, keyboard browsing never changes the agent and search can leave Favorites",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("model-keys-ar"), {
      language: "ar",
      appearance: "light",
    });
    try {
      const { page } = app;
      const say = messagesOf("ar");
      const picker = menu(page);
      await openScreen(page, "workspace/kestrel/agent");
      await trigger(page).click();
      const search = picker.getByRole("combobox");
      await shown(picker.getByRole("option", { name: model }));
      await search.press("Alt+ArrowUp");
      assert.equal(await picker.locator("[role=toolbar] button:focus").count(), 1);
      await page.keyboard.press("ArrowLeft");
      assert.equal(await search.evaluate((input) => document.activeElement === input), true);
      await search.fill("lumen");
      await page.keyboard.press("Alt+ArrowDown");
      await shown(picker.getByRole("button", { name: say("composer.unfavorite", { model }) }));
      await page.keyboard.press("ControlOrMeta+Shift+ArrowDown");
      await shown(activeTab(page, say("composer.ownCodex")));
      assert.equal(await search.inputValue(), "");
      await shown(trigger(page).getByText("Work"));
      await page.keyboard.press("ControlOrMeta+Shift+m");
      await shown(picker, { state: "hidden" });
      await trigger(page).click();
      await shown(activeTab(page, say("composer.favorites")));
      await search.fill("  GPT-6.2-Mini ");
      assert.equal(await picker.getByRole("option", { name: "GPT-6.2-Mini" }).count(), 1);
      await page.keyboard.press("Enter");
      await shown(trigger(page).getByText("GPT-6.2-Mini"));
      await shown(trigger(page).getByText("Work"));
    } finally {
      await app.close();
    }
  },
);

void test(
  "in ar, a favourite keeps its account across restarts and a shortcut picks it",
  LIMIT,
  async () => {
    const folder = freshFolder("model-favorites-ar");
    const settings = { language: "ar", appearance: "dark" } as const;
    const say = messagesOf("ar");
    const first = await startApp(folder, settings);
    try {
      await openScreen(first.page, "workspace/kestrel/agent");
      await browse(first.page, say);
    } finally {
      await first.close();
    }
    const app = await startApp(folder, settings);
    try {
      const { page } = app;
      const picker = menu(page);
      await openScreen(page, "workspace/kestrel/agent");
      await trigger(page).click();
      await shown(activeTab(page, say("composer.favorites")));
      await shown(picker.getByRole("option", { name: model }));
      assert.equal(await picker.getByRole("option").count(), 1);
      await page.keyboard.press("ControlOrMeta+1");
      await shown(trigger(page).getByText("Side projects"));
      await shown(trigger(page).getByText(model));
      const heading = picker.locator("[data-part=agent-efforts] bdi");
      await shown(heading);
      assert.equal(await heading.textContent(), model);
      assert.equal(await heading.evaluate((line) => line.scrollHeight <= line.clientHeight), true);
      await page.screenshot({ path: join(shots, "ar-favorite.png") });
      await picker.getByRole("button", { name: say("composer.unfavorite", { model }) }).click();
      await shown(picker.getByText(say("composer.noFavorites")));
      await picker.getByRole("button", { name: say("composer.allModels") }).click();
      const search = picker.getByRole("combobox");
      await search.fill("astra");
      await page.keyboard.press("ControlOrMeta+1");
      await shown(trigger(page).getByText("GPT-6.2-Astra"));
      await picker.getByRole("button", { name: say("composer.manageProviders") }).click();
      await shown(picker, { state: "hidden" });
      await shown(page.getByRole("heading", { name: say("settings.providers.title") }).first());
    } finally {
      await app.close();
    }
  },
);
