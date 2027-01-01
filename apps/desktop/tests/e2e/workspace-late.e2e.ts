// What the workspace says of a read or a save that failed, and that it takes the words back once
// the next one works: the side chat it could not read, and a job it could not save. And the menu of
// models keeps the picked one in sight.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts workspace-late
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { SMALLEST } from "../../src/main/window-place.ts";
import { PICKER_ACCOUNTS } from "../../src/renderer/preview/data/picker.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { SIDE_CHANNELS } from "../../src/shared/side-chat.ts";
import { startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  openScreen,
  setPageSize,
  shown,
  shownAt,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { browserBar } from "./fill-steps.ts";
import { attachmentShot } from "./fit-steps.ts";
import { givesAnswer, holdsAnswer } from "./hold-steps.ts";
import { send } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { atNewTab, plus } from "./new-tab-steps.ts";
import { gone, side, sideButton, sideField } from "./side-chat-steps.ts";
import { FAILS } from "./wake-words.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const LIMITS = join(import.meta.dirname, "limit-main.ts");
const shots = join(import.meta.dirname, "../../dist/e2e/workspace-late");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** Lets each call on `channel` fail from now on, and waits until the main process does. */
async function fails(page: Page, data: string, channel: string) {
  await page.evaluate((words) => {
    console.log(words);
  }, FAILS + channel);
  // The words come in their order, so what this hold answers comes after them.
  await holdsAnswer(page, data, "nothing-asks-this");
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const) {
  const say = messagesOf(language);

  void test(
    `in ${language}, a side chat that could not be read says so, and Try again reads it`,
    LIMIT,
    async () => {
      const data = freshFolder(`workspace-late-side-${language}`);
      const workspace = join(data, "workspace");
      mkdirSync(workspace);
      // Made-up data only (AGENTS.md, rule 8).
      const id = await Effect.runPromise(
        Effect.provide(
          addApplication({
            company: "Kestrel Maps",
            roleTitle: "Frontend Engineer",
            location: null,
            sourceUrl: forms.pageUrl("employer"),
            status: "needs_you",
          }),
          storageLayer(workspace),
        ),
      );
      const app = await startApp(data, { language, appearance }, { main: LIMITS });
      const { page } = app;
      try {
        await fails(page, data, SIDE_CHANNELS.read);
        await page.evaluate((to) => {
          location.hash = to;
        }, `#workspace/${id}`);
        await sideButton(page).click({ timeout: STEP_MS });
        const failed = side(page).getByText(say("side.readFailed"), { exact: true });
        await shown(failed);
        const about = side(page).getByText(say("side.about"), { exact: true });
        assert.equal(await about.count(), 0, "it says that nothing was asked yet");
        await shown(sideField(page));
        await attachmentShot(page, join(shots, `${language}-side-chat.png`));

        const again = side(page).getByRole("button", { name: say("run.tryAgain") });
        await again.click();
        await shown(
          side(page).getByText(say("run.failedAgain", { words: say("side.readFailed") })),
        );
        await holdsAnswer(page, data, SIDE_CHANNELS.read);
        await givesAnswer(page, SIDE_CHANNELS.read);
        await again.click();
        await shown(about);
        assert.equal(await again.count(), 0);
      } finally {
        await app.close();
      }
    },
  );
}

void test("a page comes back after a job that could not be saved", LIMIT, async () => {
  const say = messagesOf("en");
  const data = freshFolder("workspace-late-save");
  const app = await startApp(data, { language: "en", appearance: "light" }, { main: LIMITS });
  const { page } = app;
  try {
    const bar = browserBar(page);
    const address = bar.getByRole("textbox", { name: say("browser.address") });
    await address.fill(forms.pageUrl("employer"), { timeout: STEP_MS });
    await address.press("Enter");
    const save = bar.getByRole("button", { name: say("browser.saveJob"), disabled: false });
    await shown(save, { timeout: STEP_MS });
    await fails(page, data, CHANNELS.saveTabJob);
    await save.click();
    const trouble = bar.getByText(say("browser.trouble"), { exact: true });
    await shown(trouble);
    await bar.getByRole("button", { name: say("browser.reload") }).click();
    await shown(trouble, gone);
    await save.click();
    await shown(trouble);
    await plus(page, say).click();
    await atNewTab(page, say);
  } finally {
    await app.close();
  }
});

void test(
  "the page follows a late start though its search was removed meanwhile",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const data = freshFolder("workspace-late-removed");
    const app = await startApp(data, { language: "en", appearance: "light" }, { main: LIMITS });
    const { page } = app;
    try {
      const search = await page.evaluate(() => window.applycalm.addSearch("Maps, remote"));
      await page.evaluate((to) => {
        location.hash = to;
      }, `#workspace/new/${search}`);
      const crumb = page.locator("header").getByText("Maps, remote", { exact: true });
      await shown(crumb, { timeout: STEP_MS });
      await page.evaluate((id) => window.applycalm.removeSearch(id), search);
      await shown(crumb, gone);
      await holdsAnswer(page, data, CHANNELS.startJob, { kind: "started", application: "7" });
      await send(page, say, forms.pageUrl("employer"));
      await givesAnswer(page, CHANNELS.startJob);
      await shownAt(page, /#workspace\/7$/u, { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

/** As low as the window goes, where the menu over a long message has less than its usual height. */
const LOW = { width: 1280, height: SMALLEST.height };
const LONG_MESSAGE = Array.from({ length: 12 }, (_, line) => `Made-up note ${line + 1}`).join("\n");
/** More than the menu has room for there. */
const STARRED = PICKER_ACCOUNTS.flatMap(({ id }) =>
  ["gpt-6.2-astra", "gpt-6.2-mini", "gpt-6.2-lumen", "gpt-6.2-flex"].map((model) => ({
    source: id,
    model,
  })),
);

/** Whether the picked model's row is in sight in a list too long for its place. */
const inSight = () => {
  const list = document.querySelector("[data-part=agent-models] [role=listbox]");
  const row = list?.querySelector("[role=option][aria-selected=true]")?.getBoundingClientRect();
  const room = list?.getBoundingClientRect();
  // The place shrinks step by step, and the row can be in sight until it is at its smallest.
  if (!list || !row || !room || list.scrollHeight * 0.7 < list.clientHeight) return false;
  return row.top >= room.top && row.bottom <= room.bottom + 1;
};

void test("the picked favourite stays in sight once one above it went", LIMIT, async () => {
  const app = await startApp(freshFolder("workspace-late-picked"), {
    language: "en",
    appearance: "light",
  });
  const { page } = app;
  try {
    await page.evaluate((kept) => {
      localStorage.setItem("applycalm.model.favorites", kept);
    }, JSON.stringify(STARRED));
    await openScreen(page, "workspace/kestrel/agent");
    await page.locator("[data-part=agent]").getByRole("textbox").fill(LONG_MESSAGE);
    await page.locator("[data-part=agent-picker]").click();
    const picker = page.locator("[data-part=agent-popup]");
    const rows = picker.getByRole("option");
    await shown(rows.last());
    const before = await rows.count();
    await rows.last().click();
    await shown(picker.getByRole("option", { selected: true }));
    await picker.getByRole("combobox").focus();
    await page.keyboard.press("Home");
    await page.keyboard.press("Alt+ArrowDown");
    await shownWhen(
      page,
      ({ less }) => document.querySelectorAll("[role=option]").length === less,
      { less: before - 1 },
      { timeout: STEP_MS },
    );
    await setPageSize(page, LOW);
    await shownWhen(page, inSight, {}, { timeout: STEP_MS });
  } finally {
    await app.close();
  }
});

after(() => {
  neverInFront();
});
