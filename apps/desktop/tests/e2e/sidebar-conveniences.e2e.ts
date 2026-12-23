// What the sidebar and the message box offer for going through applications one after another, as
// T3 Code's do (T3_FEATURES §2). Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, listApplications } from "@applycalm/core/applications";
import { keepMessage, takeMessages } from "@applycalm/core/messages";
import { askQuestion } from "@applycalm/core/questions";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, setPageSize, shown, startApp, watchFront } from "./app.ts";
import { drawn } from "./find-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/sidebar-conveniences");
mkdirSync(shots, { recursive: true });
const MOD = process.platform === "darwin" ? "Meta" : "Control";
const ROLES = ["Seed Librarian", "Map Editor", "Garden Planner"] as const;

const linkOf = (role: string) => `http://127.0.0.1:1/${encodeURIComponent(role)}`;

async function seed(folder: string): Promise<readonly number[]> {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  const add = Effect.forEach(ROLES, (roleTitle) =>
    addApplication({
      company: "Orchard Lane",
      roleTitle,
      location: null,
      sourceUrl: linkOf(roleTitle),
      status: "in_progress",
    }),
  );
  return Effect.runPromise(Effect.provide(add, storageLayer(workspace)));
}

const sidebar = (page: Page) => page.locator("[data-part=sidebar-dock]");
const working = (page: Page) => sidebar(page).locator("nav[aria-labelledby] li");
const row = (page: Page, role: string) =>
  working(page).getByRole("link", { name: new RegExp(role, "u") });
const notice = (page: Page) => sidebar(page).locator("[data-part=undo]");
const undoButton = (page: Page) => notice(page).getByRole("button");

async function choose(page: Page, role: string, label: string): Promise<void> {
  await row(page, role).click({ button: "right" });
  await page.getByRole("dialog").getByRole("option", { name: label, exact: true }).click();
}

async function open(page: Page, role: string): Promise<void> {
  await row(page, role).click();
  await shown(row(page, role).and(page.locator('[aria-current="page"]')));
}

async function archives(page: Page, say: Say, role: string): Promise<void> {
  await choose(page, role, say("commands.archive"));
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: say("commands.archive"), exact: true })
    .click();
}

/** Settling two in a row is undone at once, by the button, and the list never moves for it. */
async function undoesSettling(page: Page, say: Say, shot: string): Promise<void> {
  await choose(page, "Seed Librarian", say("record.settle"));
  await shown(notice(page));
  await choose(page, "Map Editor", say("record.settle"));
  await shown(notice(page).getByText(say("undo.many", { what: say("undo.settled"), number: "2" })));
  assert.equal(await working(page).count(), 1);
  await page.screenshot({ path: join(shots, `undo-${shot}.png`) });
  await undoButton(page).click();
  await shown(row(page, "Seed Librarian"));
  await shown(row(page, "Map Editor"));
  await shown(notice(page), { state: "detached" });
  const said = page.locator("[data-part=undo-said]").getByText(say("undo.done"));
  await shown(said, { state: "attached" });
}

/** Undoing an archive puts the application back with its words, and opens it where it was open. */
async function undoesArchiving(page: Page, say: Say): Promise<void> {
  await open(page, "Garden Planner");
  await archives(page, say, "Garden Planner");
  await shown(notice(page).getByText(say("undo.one", { what: say("undo.archived") })));
  await shown(page.locator("[data-part=record]"));
  assert.equal(await row(page, "Garden Planner").count(), 0);
  await page.keyboard.press(`${MOD}+z`);
  await shown(row(page, "Garden Planner").and(page.locator('[aria-current="page"]')));
  await shown(page.getByRole("textbox", { name: say("composer.label") }));
}

/** The key is the message box's own again once the person types there. */
async function leavesTyping(page: Page, say: Say): Promise<void> {
  const box = page.getByRole("textbox", { name: say("composer.label") });
  await choose(page, "Map Editor", say("record.settle"));
  await shown(notice(page));
  await box.click();
  await page.keyboard.type("Ask about the hours");
  await page.keyboard.press(`${MOD}+z`);
  assert.notEqual(await box.inputValue(), "Ask about the hours");
  assert.equal(await row(page, "Map Editor").count(), 0);
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `an application put aside comes back with one press in ${language}`,
    LIMIT,
    async () => {
      const folder = freshFolder(`sidebar-conveniences-undo-${language}`);
      await seed(folder);
      const say = messagesOf(language);
      const { page, close } = await startApp(folder, { language, appearance });
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await undoesSettling(page, say, `${language}-${appearance}`);
        await undoesArchiving(page, say);
        await leavesTyping(page, say);
      } finally {
        await close();
      }
    },
  );

const nameField = (page: Page, say: Say) =>
  sidebar(page).getByRole("textbox", { name: say("commands.nameField") });
const NAMES = { en: "Maps, my first pick", ar: "الخرائط، خياري الأول" } as const;

/** The menu turns the row into a field, and the name given shows in the sidebar alone. */
async function renames(page: Page, say: Say, language: "en" | "ar", shot: string): Promise<void> {
  await open(page, "Map Editor");
  await choose(page, "Map Editor", say("commands.rename"));
  const field = nameField(page, say).and(page.locator(":focus"));
  await shown(field);
  assert.equal(await field.inputValue(), "Map Editor");
  // The field starts with its text selected, so typing takes its place.
  await page.keyboard.type(NAMES[language]);
  await page.screenshot({ path: join(shots, `rename-${shot}.png`) });
  await page.keyboard.press("Enter");
  await shown(row(page, NAMES[language]).and(page.locator(":focus")));
  await shown(page.getByRole("heading", { name: "Map Editor" }));
  assert.equal(await row(page, "Map Editor").count(), 0);
}

/** Escape leaves the name, and an empty one brings the job's own role back. */
async function namesBack(page: Page, say: Say, name: string): Promise<void> {
  await page.keyboard.press("F2");
  await shown(nameField(page, say).and(page.locator(":focus")));
  await page.keyboard.type("Not this");
  await page.keyboard.press("Escape");
  await shown(row(page, name).and(page.locator(":focus")));
  await page.keyboard.press("F2");
  await shown(nameField(page, say).and(page.locator(":focus")));
  await page.keyboard.press("Delete");
  await page.keyboard.press("Enter");
  await shown(row(page, "Map Editor"));
}

/** What the agent and the guard read of every job, which a name must never change. */
const jobsIn = async (folder: string) =>
  (
    await Effect.runPromise(
      Effect.provide(listApplications, storageLayer(join(folder, "workspace"))),
    )
  ).map(({ company, roleTitle }) => ({ company, roleTitle }));

for (const [language, appearance] of [
  ["en", "dark"],
  ["ar", "light"],
] as const)
  void test(
    `an application takes a name of the person's own in the sidebar in ${language}`,
    LIMIT,
    async () => {
      const folder = freshFolder(`sidebar-conveniences-rename-${language}`);
      await seed(folder);
      const before = await jobsIn(folder);
      const say = messagesOf(language);
      const { page, close } = await startApp(folder, { language, appearance });
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await renames(page, say, language, `${language}-${appearance}`);
        assert.deepEqual(await jobsIn(folder), before);
        await namesBack(page, say, NAMES[language]);
      } finally {
        await close();
      }
    },
  );

const SAID = {
  en: { person: "Lead with the map work.", agent: "I found the form on the employer's page." },
  ar: { person: "ابدأ بعمل الخرائط.", agent: "وجدت النموذج في موقع جهة العمل." },
} as const;

/** One message of the person and one of the agent, in the application of `role`. */
async function seedTalk(folder: string, application: number, language: "en" | "ar") {
  const talk = Effect.gen(function* () {
    yield* keepMessage(application, SAID[language].person);
    const run = yield* startRun(application, "codex");
    yield* takeMessages(application);
    yield* addRunEvent(run, { kind: "agent", text: SAID[language].agent });
    yield* endRun(run, "ended");
  });
  await Effect.runPromise(Effect.provide(talk, storageLayer(join(folder, "workspace"))));
}

/** What the page copies goes to its root, so no test touches the person's own clipboard. */
const keepCopies = (page: Page) =>
  page.evaluate(() => {
    navigator.clipboard.writeText = (text) => {
      if (document.documentElement.dataset["refuses"]) return Promise.reject(new Error("Refused"));
      document.documentElement.dataset["copied"] = text;
      return Promise.resolve();
    };
  });
const copied = (page: Page) => page.locator("html").getAttribute("data-copied");

/** The button shows by the pointer or the keyboard on its message, and copies that message alone. */
async function copiesMessages(page: Page, say: Say, words: { person: string; agent: string }) {
  const buttons = page.locator("[data-part=feed] [data-part=copy-message]");
  // The link that began the application is the person's first message.
  const texts = [linkOf("Map Editor"), words.person, words.agent];
  assert.equal(await buttons.count(), texts.length);
  for (const [at, text] of texts.entries()) {
    await page.locator("[data-part=feed]").getByText(text, { exact: true }).hover();
    const button = buttons.nth(at);
    await drawn(page);
    assert.equal(
      await button.evaluate((one) => one.checkVisibility({ opacityProperty: true })),
      true,
    );
    await button.click();
    await shown(button.and(page.getByRole("button", { name: say("feed.messageCopied") })));
    assert.equal(await copied(page), text);
  }
}

/** The menu copies the ID, and the foot of the sidebar says so for a moment. */
async function copiesId(page: Page, say: Say, id: number, shot: string): Promise<void> {
  const said = sidebar(page).locator("[data-part=said]");
  await choose(page, "Map Editor", say("commands.copyId"));
  await shown(said.getByText(say("commands.idCopied")));
  assert.equal(await copied(page), String(id));
  await page.screenshot({ path: join(shots, `copy-${shot}.png`) });
  await shown(said, { state: "detached" });
  await page.evaluate(() => {
    document.documentElement.dataset["refuses"] = "yes";
  });
  await choose(page, "Map Editor", say("commands.copyId"));
  await shown(said.getByText(say("commands.idNotCopied")));
}

for (const [language, appearance] of [
  ["en", "light"],
  ["ar", "dark"],
] as const)
  void test(`a message and an application's ID can be copied in ${language}`, LIMIT, async () => {
    const folder = freshFolder(`sidebar-conveniences-copy-${language}`);
    const [, editor] = await seed(folder);
    assert.ok(editor !== undefined);
    await seedTalk(folder, editor, language);
    const say = messagesOf(language);
    const { page, close } = await startApp(folder, { language, appearance });
    try {
      await setPageSize(page, { width: 1280, height: 800 });
      await keepCopies(page);
      await open(page, "Map Editor");
      await copiesMessages(page, say, SAID[language]);
      await copiesId(page, say, editor, `${language}-${appearance}`);
    } finally {
      await close();
    }
  });

const WORDS = { en: "I can start in March.", ar: "أستطيع البدء في مارس." } as const;

/** The agent asked something about each of `applications`, and its turn ended. */
const ask = (folder: string, applications: readonly number[]) =>
  Effect.runPromise(
    Effect.provide(
      Effect.forEach(applications, (application) =>
        Effect.gen(function* () {
          const run = yield* startRun(application, "codex");
          yield* askQuestion(run, { question: "When could you start?" });
          yield* endRun(run, "ended");
        }),
      ),
      storageLayer(join(folder, "workspace")),
    ),
  );

/** The messages the page's app keeps for `application`. */
const messagesIn = (page: Page, application: number) =>
  page.evaluate(
    async (id) => (await window.applycalm.getJob(id)).messages.map(({ text }) => text),
    String(application),
  );

for (const [language, appearance] of [
  ["en", "dark"],
  ["ar", "light"],
] as const)
  void test(
    `Cmd or Ctrl+Enter sends and opens the next one that waits in ${language}`,
    LIMIT,
    async () => {
      const folder = freshFolder(`sidebar-conveniences-next-${language}`);
      const [librarian, editor, planner] = await seed(folder);
      assert.ok(librarian !== undefined && editor !== undefined && planner !== undefined);
      await ask(folder, [librarian, planner]);
      const say = messagesOf(language);
      const { page, close } = await startApp(folder, { language, appearance });
      try {
        await setPageSize(page, { width: 1280, height: 800 });
        await open(page, "Garden Planner");
        const box = page.getByRole("textbox", { name: say("composer.label") });
        await box.fill(WORDS[language]);
        await box.press(`${MOD}+Enter`);
        // Map Editor waits on nothing, so it is passed over.
        await shown(row(page, "Seed Librarian").and(page.locator('[aria-current="page"]')));
        assert.deepEqual(await messagesIn(page, planner), [WORDS[language]]);
        assert.deepEqual(await messagesIn(page, librarian), []);
        assert.equal(await box.inputValue(), "");
        // The page has drawn itself at its new size before the picture.
        await page.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
        );
        await page.screenshot({ path: join(shots, `next-${language}-${appearance}.png`) });
        // Enter alone sends and stays.
        await box.fill(WORDS[language]);
        await box.press("Enter");
        await shown(page.locator("[data-from=person]").getByText(WORDS[language]));
        await shown(row(page, "Seed Librarian").and(page.locator('[aria-current="page"]')));
      } finally {
        await close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
