// The control that says whether the agent asks before each step (T3_FEATURES §4): the default in
// Settings, and the choice of one application in its message box. Pictures in dist/e2e/step-mode.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  assertNoErrorsLogged,
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { labelOf, modeList, pickMode, stepPicker } from "./step-mode.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const PICTURES = fileURLToPath(new URL("../../dist/e2e/step-mode", import.meta.url));
mkdirSync(PICTURES, { recursive: true });
const LONG_MODEL = "openai/sample-of-a-long-model-name-with-extended-context";
const NARROW = { width: 960, height: 640 };
const WIDE = { width: 1280, height: 800 };
/** The least of the row the agent picker keeps, so that a model is known by the start of its name. */
const AGENT_ROOM = 112;

const savedSettings = (userData: string): unknown =>
  JSON.parse(readFileSync(join(userData, "settings.json"), "utf8"));

/** Fails unless the open list lies whole inside the agent pane, as the browser covers the rest. */
async function assertInPane(page: Page) {
  const [pane, list] = [
    await page.locator('[data-part="feed"]').boundingBox(),
    await modeList(page).boundingBox(),
  ];
  assert.ok(pane && list);
  assert.ok(list.x >= pane.x && list.x + list.width <= pane.x + pane.width, "under the browser");
}

/** Gives the application a model whose name fills the row of the message box. */
async function pickLongModel(page: Page) {
  const pick = { application: shownId(page), pi: true, model: LONG_MODEL } as const;
  await page.evaluate(async (chosen) => {
    await window.applycalm.changeSettings({ piModel: chosen.model });
    await window.applycalm.pickJobAgent(chosen);
  }, pick);
}

/** Fails unless the drafts and both pickers stand whole in their row, one beside the other. */
async function assertRowHolds(page: Page) {
  const [drafts, mode, agent, form] = await Promise.all([
    page.locator("[data-part=stash]").boundingBox(),
    stepPicker(page).boundingBox(),
    page.locator("[data-part=agent-picker]").boundingBox(),
    page
      .locator("form")
      .filter({ has: stepPicker(page) })
      .boundingBox(),
  ]);
  assert.ok(drafts && mode && agent && form);
  const row = drafts.x < agent.x ? [drafts, mode, agent] : [agent, mode, drafts];
  const [first, , last] = row;
  assert.ok(first && last);
  for (const [place, part] of row.entries()) {
    const next = row[place + 1];
    if (next) assert.ok(part.x + part.width <= next.x, "one control lies over the next");
  }
  assert.ok(first.x >= form.x && last.x + last.width <= form.x + form.width, "past the box");
  assert.ok(agent.width >= AGENT_ROOM, `the agent's name has ${agent.width} px`);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language}, a default is picked in Settings and another for one application`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`step-mode-${language}`);
      const turns = [{ calls: firstTurnCalls(FORM) }];
      writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns }));
      const app = await startApp(userData, { language, appearance });
      const { page } = app;
      const shot = (name: string) =>
        attachmentShot(page, join(PICTURES, `${name}-${language}-${appearance}.png`));
      try {
        await openSettings(page, "general");
        await shown(stepPicker(page));
        assert.equal(await stepPicker(page).getAttribute("aria-label"), labelOf(say, "fill"));
        await stepPicker(page).click();
        await shown(modeList(page));
        await shot("setting");
        await page.keyboard.press("Escape");
        await pickMode(page, say, "ask");
        assert.deepEqual(savedSettings(userData), { language, appearance, stepMode: "ask" });

        await page.evaluate(() => {
          location.hash = "#workspace/new";
        });
        await send(page, say, LINK);
        await siteCard(page, say, FORM);
        // An application with no pick of its own goes by Settings.
        assert.equal(await stepPicker(page).getAttribute("aria-label"), labelOf(say, "ask"));
        assert.equal(
          await stepPicker(page).getAttribute("title"),
          `${labelOf(say, "ask")}. ${say("stepMode.askNote")}`,
        );
        await pickLongModel(page);
        await shown(page.locator("[data-part=agent-picker]").filter({ hasText: "sample" }));
        for (const [size, name] of [
          [NARROW, "picker-narrow"],
          [WIDE, "picker"],
        ] as const) {
          await setPageSize(page, size);
          // The mode keeps its short name beside a model whose name fills the row, and in the
          // narrowest pane its icon stands alone.
          const short = stepPicker(page).getByText(say("stepMode.askShort"), { exact: true });
          await shown(short, { state: size === NARROW ? "hidden" : "visible" });
          await assertRowHolds(page);
          await shot(name.replace("picker", "row"));
          await stepPicker(page).click();
          await shown(modeList(page));
          await assertInPane(page);
          await shot(name);
          await page.keyboard.press("Escape");
        }
        await pickMode(page, say, "fill");
        assert.deepEqual(savedSettings(userData), {
          language,
          appearance,
          stepMode: "ask",
          piModel: LONG_MODEL,
        });
      } finally {
        await app.close();
      }
      assertNoErrorsLogged(userData);
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
