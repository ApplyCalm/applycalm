// The choices of General (docs/T3_FEATURES.md §11: font size, contrast, motion, time format, send
// key and confirmations), each made as a person makes it and then seen at work on made-up data. The
// screens are then drawn in English and Arabic at the largest text with the strongest contrast. It
// keeps a picture of each in apps/desktop/dist/e2e/choices.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts choices
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { Page } from "playwright-core";
import {
  freshFolder,
  LIMIT,
  openScreen,
  openSettings,
  setPageSize,
  shown,
  shownAt,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/choices");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const ROLE = "Garden Planner";

const QUESTION = "When could you start?";
const ANSWERED = {
  question_canonical: QUESTION,
  question_variants_json: "[]",
  category: "custom",
  auto_fill: 1,
  answer_text: "In March.",
  language: "en",
  language_code: "en",
  updated_at: "2026-12-18T08:00:00.000Z",
};

/** One made-up application in progress, and one saved answer. */
async function seed(folder: string): Promise<string> {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const added = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`INSERT INTO qa_memory ${sql.insert(ANSWERED)}`;
    return yield* addApplication({
      company: "Orchard Lane",
      roleTitle: ROLE,
      location: null,
      sourceUrl: "http://127.0.0.1:1/planner",
      status: "in_progress",
    });
  });
  return String(await Effect.runPromise(Effect.provide(added, storageLayer(workspace))));
}

const choice = (page: Page, group: string, name: string) =>
  page.getByRole("radiogroup", { name: group }).getByRole("radio", { name, exact: true });

/** Presses a choice of a group, and waits until the main process saved it. */
async function choose(page: Page, group: string, name: string): Promise<void> {
  await choice(page, group, name).click();
  await shown(choice(page, group, name).and(page.locator("[aria-checked=true]")));
}

const rootLook = (page: Page) =>
  page.evaluate(() => {
    const { fontSize, color } = getComputedStyle(document.body);
    return { size: fontSize, ink: color };
  });

const TIMES = "main time";

/** Each choice of the page is on its default, and then is changed. */
async function change(page: Page, say: Say): Promise<void> {
  for (const [group, first] of [
    ["textSize.label", "textSize.standard"],
    ["contrast.label", "contrast.standard"],
    ["motion.label", "motion.system"],
    ["timeFormat.label", "timeFormat.language"],
    ["sendKey.label", "sendKey.enter"],
    ["whileWorking.label", "whileWorking.now"],
    ["askBefore.archive", "askBefore.ask"],
    ["askBefore.forget", "askBefore.ask"],
  ] as const)
    assert.equal(
      await choice(page, say(`settings.${group}`), say(`settings.${first}`)).getAttribute(
        "aria-checked",
      ),
      "true",
      group,
    );
  await choose(page, say("settings.textSize.label"), say("settings.textSize.larger"));
  await choose(page, say("settings.contrast.label"), say("settings.contrast.more"));
  await choose(page, say("settings.motion.label"), say("settings.motion.less"));
  await choose(page, say("settings.timeFormat.label"), say("settings.timeFormat.h24"));
  await page
    .getByRole("radiogroup", { name: say("settings.sendKey.label") })
    .getByRole("radio")
    .last()
    .click();
  await choose(page, say("settings.askBefore.archive"), say("settings.askBefore.dont"));
  await choose(page, say("settings.askBefore.forget"), say("settings.askBefore.dont"));
}

/** Enter writes a line, and Cmd or Ctrl with it does not. */
async function sendsWithMod(page: Page, say: Say): Promise<void> {
  const box = page.getByRole("textbox", { name: say("composer.label") });
  await box.fill("One");
  await box.press("Enter");
  await box.pressSequentially("two");
  assert.equal(await box.inputValue(), "One\ntwo");
  await box.press("ControlOrMeta+Enter");
  assert.equal(await box.inputValue(), "One\ntwo");
  await box.fill("");
}

/** The screens a larger text could break, and the window at its usual and its smallest size. */
const DRAWN = [
  "workspace",
  "workspace/new",
  "workspace/kestrel/filling",
  "workspace/saffron",
  "applications",
  "applications/saltmarsh",
  "profile",
  "answers",
  "cv",
  "settings/general",
  "settings/codex",
] as const;
const SIZES = [
  { width: 1280, height: 900 },
  { width: 960, height: 640 },
] as const;

/** Whether the page or its main part scrolls sideways, which no size of text may cause. */
const sideways = (page: Page) =>
  page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll("main")].some(
      (part) => part.scrollWidth > part.clientWidth,
    ),
  );

/** What a larger text pushed out of its place: the site in the browser's bar, a step's arrow, a fact. */
const pushedOut = (page: Page) =>
  page.evaluate(() => {
    const [hosts, arrows, facts] = [
      "[data-host]",
      "[data-part=step] [role=button] > svg",
      "[data-part=agent] header dl",
    ].map((parts) => [...document.querySelectorAll(parts)]);
    const held = [
      ...(hosts ?? []).map((host) => [host, host.parentElement] as const),
      ...(arrows ?? []).map((arrow) => [arrow, arrow.closest("[data-part=agent]")] as const),
    ];
    const out = held.filter(([part, holder]) => {
      const [box, room] = [part.getBoundingClientRect(), holder?.getBoundingClientRect()];
      return room !== undefined && (box.left < room.left - 1 || box.right > room.right + 1);
    });
    return [
      ...out.map(([part]) => part.closest("li, p")?.textContent),
      ...(facts ?? [])
        .filter((list) => list.clientHeight > 2 * (list.firstElementChild?.clientHeight ?? 0))
        .map(() => "facts on more than one line"),
    ];
  });

async function drawAll(page: Page, name: string): Promise<void> {
  const flaws: string[] = [];
  for (const size of SIZES) {
    await setPageSize(page, size);
    for (const screen of DRAWN) {
      await openScreen(page, screen);
      await attachmentShot(
        page,
        join(shots, `${name}-${screen.replaceAll("/", "-")}-${String(size.width)}.png`),
      );
      const where = `${screen} at ${String(size.width)}`;
      assert.equal(await sideways(page), false, where);
      flaws.push(...(await pushedOut(page)).map((flaw) => `${where}: ${flaw}`));
    }
  }
  assert.deepEqual(flaws, []);
}

/** With the question off, Archive in the row's menu archives at once. */
async function archivesAtOnce(page: Page, say: Say, id: string): Promise<void> {
  await page.goto("applycalm://app/index.html#workspace");
  const row = page.locator("[data-part=sidebar]").getByRole("link", { name: ROLE });
  await shown(row);
  await row.click({ button: "right" });
  await page.getByRole("option", { name: say("commands.archive"), exact: true }).click();
  await shown(row, { state: "detached" });
  assert.equal(await page.getByRole("alertdialog").count(), 0);
  const record = await page.evaluate((key) => window.applycalm.getRecord(key), id);
  assert.equal(record.application.status, "archived");
}

/** With the question off, Remove in a saved answer's form removes it at once. */
async function forgetsAtOnce(page: Page, say: Say): Promise<void> {
  await page.goto("applycalm://app/index.html#answers");
  await page
    .getByRole("link", { name: say("answers.edit", { question: QUESTION }) })
    .click({ timeout: STEP_MS });
  await page.getByRole("button", { name: say("answers.remove") }).click();
  await shown(page.getByText(say("answers.none"), { exact: true }), { timeout: STEP_MS });
  assert.equal(await page.getByRole("alertdialog").count(), 0);
  assert.deepEqual(await page.evaluate(() => window.applycalm.listSavedAnswers()), []);
}

/** In a new application too, Enter writes a line, and Cmd or Ctrl with it sends the words. */
async function sendsNew(page: Page, say: Say): Promise<void> {
  await page.goto("applycalm://app/index.html#workspace/new");
  const box = page.getByRole("textbox", { name: say("composer.label") });
  await box.fill("http://127.0.0.1:1/baker");
  await box.press("Enter");
  assert.equal(await box.inputValue(), "http://127.0.0.1:1/baker\n");
  await box.press("ControlOrMeta+Enter");
  await shownAt(page, /workspace\/\d+$/, { timeout: STEP_MS });
}

void test(
  "each choice of General is at work once made, and the look stays (ar, dark)",
  LIMIT,
  async () => {
    const say = messagesOf("ar");
    const folder = freshFolder("choices-ar");
    const id = await seed(folder);
    const app = await startApp(folder, { language: "ar", appearance: "dark" });
    try {
      const { page } = app;
      await setPageSize(page, { width: 1280, height: 900 });
      await openSettings(page, "general");
      await attachmentShot(page, join(shots, "ar-dark-general-default.png"));
      assert.equal((await rootLook(page)).size, "14px");
      await change(page, say);
      assert.deepEqual(await rootLook(page), {
        size: "18px",
        ink: "rgb(255, 255, 255)",
      });
      await openScreen(page, "workspace");
      const times = await page.locator(TIMES).allInnerTexts();
      assert.ok(
        times.some((time) => /^\d\d:\d\d$/.test(time)),
        times.join(),
      );
      assert.ok(
        times.every((time) => !/[AP]M|[صم]$/.test(time)),
        times.join(),
      );
      await sendsWithMod(page, say);
      await archivesAtOnce(page, say, id);
      await forgetsAtOnce(page, say);
      await sendsNew(page, say);
    } finally {
      await app.close();
    }
    const again = await startApp(folder);
    try {
      await shownWhen(again.page, () => document.documentElement.dataset["motion"] === "less");
      assert.equal((await rootLook(again.page)).size, "18px");
    } finally {
      await again.close();
    }
  },
);

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`every screen holds the largest text (${language}, ${appearance})`, LIMIT, async () => {
    const app = await startApp(freshFolder(`choices-${language}-${appearance}`), {
      language,
      appearance,
      textSize: "larger",
      contrast: "more",
    });
    try {
      await drawAll(app.page, `${language}-${appearance}`);
    } finally {
      await app.close();
    }
  });

void test("the app never came to the front while the tests ran", neverInFront);
