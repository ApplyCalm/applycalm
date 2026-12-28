// A CV import goes on while the person is on another page (ARCHITECTURE §7, step 1): the run, a
// failure and the review with every change wait in the main process. A Save leads back to the
// application that had no CV, and a quit asks before it loses the import. The AI is the scripted
// stand-in, or a stand-in for Grok Build's own tool, and calls no provider.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts import-stays
import assert from "node:assert/strict";
import { mkdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { plantCli } from "../../../../packages/harness-bridge/tests/cli/tool.ts";
import { isolated } from "../../src/renderer/format.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  providerRootOf,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { boxSays, pressInBox } from "./box-file.ts";
import { AWAY, closeWindow } from "./close-steps.ts";
import { button, comeBack, cvTitle, found, leave, PROPOSE, read, status } from "./import-steps.ts";
import { firstTurnCalls, send, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { shownWhen } from "./shown.ts";
import { signIs, signs } from "./sign-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const shots = fileURLToPath(new URL("../../dist/e2e/import-stays", import.meta.url));
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const LOOKS = [
  ["en", "dark"],
  ["ar", "light"],
] as const;

/** An account the person added to Grok Build, which runs, and one of Codex, which does not. */
const GROK_WORK = "grok-7c2e9a41-5d3b-4f68-8b1a-0e6f4c9d2a75";
const CODEX_SIDE = "codex-5e2b7c1a-3f4d-4a6b-9c8e-1d2f3a4b5c6d";
const TWO_AIS = {
  setups: [{ id: GROK_WORK, name: "Work" }],
  agentSetup: GROK_WORK,
  codexAccounts: [{ id: CODEX_SIDE, name: "Side" }],
  codexAccount: CODEX_SIDE,
} as const;

/** The card of a failed import leads to the account that ran, and to no other. */
async function leadsToWork(page: Page, say: Say): Promise<void> {
  const open = say("run.fix.open", { name: say("settings.providers.names.grok") });
  const link = page.locator("[data-part=run-fixes]").getByRole("link", { name: open, exact: true });
  await shown(link, { timeout: STEP_MS });
  assert.match((await link.getAttribute("href")) ?? "", new RegExp(`settings/grok/${GROK_WORK}$`));
}

/** An application whose person has no CV yet, up to its Add CV link, which it presses. */
async function fromApplication(page: Page, say: Say): Promise<void> {
  await send(page, say, LINK);
  const card = await siteCard(page, say, FORM);
  await card.getByRole("button", { name: say("site.confirm") }).click();
  await shown(page.getByText(say("run.ended.noCv")), { timeout: STEP_MS });
  await page
    .locator("[data-part=run-fixes]")
    .getByRole("link", { name: say("cvs.add") })
    .click();
  await shown(page.locator('[data-screen="cv/import/1"]'), { timeout: STEP_MS });
}

/** Leaves the review with a change in it, and finds the change on coming back. */
async function changeStays(page: Page, say: Say, title: string): Promise<void> {
  await cvTitle(page, say).fill(title);
  await leave(page, say);
  assert.equal(await status(page), "waits");
  await comeBack(page, say);
  await found(page, say);
  assert.equal(await cvTitle(page, say).inputValue(), title);
}

/** An empty page that asks for a CV otherwise says how the import stands, and leads to it. */
async function saysElsewhere(page: Page, say: Say, words: string, picture: string): Promise<void> {
  const open = page.getByRole("link", { name: say("import.elsewhereOpen"), exact: true });
  await shown(page.getByText(words, { exact: true }));
  await page.screenshot({ path: `${picture}-profile.png` });
  await page
    .locator("[data-part=sidebar]")
    .getByRole("link", { name: say("frame.cv") })
    .click();
  await shown(page.locator('[data-screen="cv"]'), { timeout: STEP_MS });
  await shown(page.getByText(words, { exact: true }));
  await page.screenshot({ path: `${picture}-cvs.png` });
  await open.click();
  await shown(page.locator('[data-screen="cv/import"]'), { timeout: STEP_MS });
}

/** Start over asks first, and Keep my review leaves the review as it is. */
async function startOverAsks(page: Page, say: Say, picture: string): Promise<void> {
  await button(page, say("import.startOver")).click();
  const dialog = page.getByRole("alertdialog", { name: say("import.startOverTitle") });
  await shown(dialog);
  await page.screenshot({ path: picture });
  await dialog.getByRole("button", { name: say("import.startOverKeep"), exact: true }).click();
  await shownWhen(page, () => document.querySelector("[role=alertdialog]") === null);
  await found(page, say);
}

for (const [language, appearance] of LOOKS)
  void test(
    `in ${language} and ${appearance}, an import goes on while the person is away, and Save leads back to the application`,
    LIMIT,
    async () => {
      const name = `${language}-${appearance}`;
      const picture = (part: string) => join(shots, `${name}-${part}.png`);
      const say = messagesOf(language);
      const folder = freshFolder(`import-stays-${name}`);
      const cue = join(folder, "reads-on");
      const turns = [{ calls: firstTurnCalls(FORM) }, { calls: [{ ...PROPOSE, when: cue }] }];
      writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns }));
      const app = await startApp(folder, { language, appearance });
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await fromApplication(page, say);
        assert.equal(await status(page), null);
        assert.equal(await signs(page, say, "cv"), 0);
        await read(page, say);
        await shown(button(page, say("import.stop")), { timeout: STEP_MS });
        await signIs(page, say, "cv", say("frame.signs.importReads"));
        await page.screenshot({ path: picture("reading") });

        await leave(page, say);
        await saysElsewhere(
          page,
          say,
          say("import.elsewhereReads"),
          join(shots, `${name}-reading`),
        );
        assert.equal(await status(page), "reading");
        await shown(button(page, say("import.stop")), { timeout: STEP_MS });

        // The run ends while the person looks at another page.
        await leave(page, say);
        writeFileSync(cue, "");
        await until("review", async () => ((await status(page)) === "waits" ? true : undefined));
        await signIs(page, say, "cv", say("frame.signs.importWaits"));
        await saysElsewhere(page, say, say("import.elsewhereWaits"), join(shots, `${name}-waits`));
        await found(page, say);
        await page.screenshot({ path: picture("review") });
        await changeStays(page, say, "Children's bookseller");
        await startOverAsks(page, say, picture("start-over"));

        await button(page, say("import.save")).click();
        await shown(page.locator('[data-screen="workspace/1"]'), { timeout: STEP_MS });
        const saved = say("run.ended.cvHere", { name: isolated("Shop") });
        await shown(page.getByText(saved), { timeout: STEP_MS });
        await shown(button(page, say("run.tryAgain")));
        await page.screenshot({ path: picture("back") });
        assert.equal(await status(page), null);
        assert.equal(await signs(page, say, "cv"), 0);
        const cvs = await page.evaluate(() => window.applycalm.listCvs());
        assert.deepEqual(
          cvs.map((cv) => cv.title),
          ["Children's bookseller"],
        );
      } finally {
        await app.close();
      }
    },
  );

for (const [language, appearance] of LOOKS)
  void test(
    `in ${language} and ${appearance}, a tool that fails says at which step, and the import keeps the failure`,
    LIMIT,
    async () => {
      const name = `${language}-${appearance}`;
      const picture = (part: string) => join(shots, `${name}-${part}.png`);
      const say = messagesOf(language);
      const folder = freshFolder(`import-step-${name}`);
      const bin = join(providerRootOf(folder), "bin");
      mkdirSync(bin, { recursive: true });
      const tool = plantCli(bin, "grok");
      // The stand-in reaches for a shell, so ApplyCalm ends it.
      const settings = { language, appearance, cliModel: "grok/shell", ...TWO_AIS } as const;
      const app = await startApp(folder, settings, { APPLYCALM_FAKE_HARNESS: "" });
      const { page } = app;
      const step = page.getByText(say("agentStep.lockdown"));
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await page.goto("applycalm://app/index.html#cv/import");
        await read(page, say);
        await shown(step, { timeout: STEP_MS });
        await page.screenshot({ path: picture("failed-step") });
        await leave(page, say);
        assert.equal(await status(page), "waits");
        await comeBack(page, say);
        await shown(step, { timeout: STEP_MS });
        await leadsToWork(page, say);

        // With its tool gone the second try ends in other words, so it did run again.
        unlinkSync(tool);
        await button(page, say("import.findAgain")).click();
        const grok = {
          name: say("settings.providers.names.grok"),
          again: say("import.findAgain"),
        };
        await shown(page.getByText(say("import.refused.cliMissing", grok)), { timeout: STEP_MS });
        await leadsToWork(page, say);
        plantCli(bin, "grok");
        await button(page, say("import.removeAll")).click();
        await shown(button(page, say("import.choose")), { timeout: STEP_MS });
        assert.equal(await status(page), null);

        await page.goto("applycalm://app/index.html#workspace/new");
        await send(page, say, LINK);
        await shown(step, { timeout: STEP_MS });
        await page.screenshot({ path: picture("run-step") });
      } finally {
        await app.close();
      }
    },
  );

for (const [language, appearance] of LOOKS)
  void test(
    `in ${language} and ${appearance}, a Save with no application waiting says what fits next`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const folder = freshFolder(`import-added-${language}`);
      writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns: [{ calls: [PROPOSE] }] }));
      const app = await startApp(folder, { language, appearance });
      const { page } = app;
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await comeBack(page, say);
        await read(page, say);
        await found(page, say);
        await button(page, say("import.save")).click();
        await shown(page.locator('[data-screen="cv/1/added"]'), { timeout: STEP_MS });
        const note = page.locator("[data-part=added]");
        await shown(note.getByRole("link", { name: say("cvs.addedProfile") }));
        await shown(page.locator("[data-sheet] img"), { timeout: STEP_MS });
        await page.screenshot({ path: join(shots, `${language}-${appearance}-added.png`) });
        await note.getByRole("link", { name: say("cvs.addedApply") }).click();
        await shown(page.locator('[data-screen="workspace"]'), { timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );

void test(
  "a quit asks before it loses an import, and Keep open goes on with it",
  LIMIT,
  async () => {
    const say = messagesOf("en");
    const folder = freshFolder("import-quit");
    const cue = join(folder, "reads-on");
    const turns = [{ calls: [{ ...PROPOSE, when: cue }] }];
    writeFileSync(fakeHarnessFile(folder), JSON.stringify({ turns }));
    const app = await startApp(folder, { language: "en", appearance: "light" }, AWAY);
    const { page } = app;
    try {
      await page.goto("applycalm://app/index.html#cv/import");
      await read(page, say);
      await shown(button(page, say("import.stop")), { timeout: STEP_MS });
      await closeWindow(page);
      await pressInBox(folder, say("quitting.title"), 0);
      writeFileSync(cue, "");
      await found(page, say);
      await closeWindow(page);
      await until("second box", () => boxSays(folder));
      await pressInBox(folder, say("quitting.title"), 1);
      await app.quits();
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
