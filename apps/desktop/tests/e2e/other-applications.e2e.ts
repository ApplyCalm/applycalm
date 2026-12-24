// The agent looks at the person's other applications and proposes a new one, in the real app
// (ARCHITECTURE §3.6). The agent is scripted. Pictures in dist/e2e/other-applications.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  openSettings,
  type RunningApp,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { asking, cardOf, closeForms, keptAnswers, type Look, on, press } from "./approval-steps.ts";
import { browserBar, read, tabPage, toFill, turnsIn, type } from "./fill-steps.ts";
import { attachmentShot, FIT_TURN, importCvs, importTurn, toFitCard } from "./fit-steps.ts";
import { firstTurnCalls, heard, runsShown, shownId, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
  await closeForms();
});

const FORM = forms.pageUrl("greenhouse");
const NEW_LINK = forms.pageUrl("employer");
const SHOTS = join(import.meta.dirname, "../../dist/e2e/other-applications");
mkdirSync(SHOTS, { recursive: true });
const WIDE = { width: 1280, height: 800 };
const NARROW = { width: 960, height: 640 };

// Made-up data only (AGENTS.md, rule 8).
const EMAIL = "rana@example.com";
const WORDS = {
  en: {
    others: [
      ["Kestrel Maps", "Product Designer"],
      ["Harbor Grid", "Design Systems Lead"],
      ["Lumen Press", "Support Engineer"],
    ],
    search: "design",
    why: [
      "Why do you want this job?",
      "I draw maps that people read while they walk, and I want to do that for a whole city next.",
    ],
    birth: ["When were you born?", "4 May 1991"],
    first: ["Tern Instruments", "Interface Designer"],
    second: ["Slate Harbour", "Map Designer"],
  },
  ar: {
    others: [
      ["خرائط العوسق", "مصممة منتجات"],
      ["شبكة الميناء", "مصممة أنظمة"],
      ["مطبعة لومن", "مهندسة دعم"],
    ],
    search: "مصممة",
    why: ["لماذا تريد هذه الوظيفة؟", "أرسم خرائط يقرؤها الناس وهم يمشون."],
    birth: ["ما تاريخ ميلادك؟", "4 مايو 1991"],
    first: ["أجهزة الخرشنة", "مصممة واجهات"],
    second: ["ميناء الأردواز", "مصممة خرائط"],
  },
} as const;

/** The person's other applications in the workspace of `userData`, the first with two answers. */
async function seed(userData: string, language: Look["language"]) {
  const { others, why, birth } = WORDS[language];
  const workspace = join(userData, "workspace");
  mkdirSync(workspace);
  const adding = Effect.gen(function* () {
    for (const [at, [company, roleTitle]] of others.entries()) {
      const id = yield* addApplication({
        company,
        roleTitle,
        location: null,
        sourceUrl: `https://jobs.example.com/${at}`,
        status: "applied",
      });
      if (at > 0) continue;
      const run = yield* startRun(id, "codex");
      for (const [question, text] of [why, birth]) {
        const number = yield* askQuestion(run, { question });
        yield* answerQuestion(id, { number, text, save: false });
      }
      yield* endRun(run, "ended");
    }
  });
  await Effect.runPromise(Effect.provide(adding, storageLayer(workspace)));
}

const thread = (name: string, args: object) => ({ name: `ac_thread_${name}`, arguments: args });
const launch = ([company, role]: readonly [string, string], link?: string) =>
  thread("launch", { company, role, ...(link === undefined ? {} : { link }) });

/** The app with the switch on, whose agent runs `turns` after the person's others are kept. */
async function appIn(name: string, look: Look, turns: readonly object[]) {
  const userData = freshFolder(name);
  await seed(userData, look.language);
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
  const app = await startApp(userData, { ...look, looksAtOthers: true });
  return { ...app, userData, say: messagesOf(look.language) };
}

const shotsOf =
  (page: Page, { language, appearance }: Look) =>
  async (name: string) => {
    for (const [size, end] of [
      [WIDE, ""],
      [NARROW, "-narrow"],
    ] as const) {
      await setPageSize(page, size);
      await attachmentShot(page, join(SHOTS, `${name}-${language}-${appearance}${end}.png`));
    }
    await setPageSize(page, WIDE);
  };

const feedOf = (page: Page) => page.locator("[data-part=feed]");
const askedOfNew = () => forms.requests.filter(({ path }) => path === new URL(NEW_LINK).pathname);
const said = (userData: string, tool: string) => JSON.stringify(heard(userData, tool));

/** Fails unless the application the person said yes to waits for them, with no run. */
async function waitsForContinue(app: RunningApp, say: Say, role: string) {
  const { page } = app;
  const own = shownId(page);
  await page.locator("[data-part=sidebar]").getByRole("link", { name: role }).click();
  await shown(page.getByText(say("run.ended.notStarted"), { exact: true }));
  assert.notEqual(shownId(page), own);
  assert.deepEqual(await runsShown(page), []);
}

const LOOKS = [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
  { language: "en", appearance: "dark" },
  { language: "ar", appearance: "light" },
] as const satisfies readonly Look[];

for (const look of LOOKS)
  void test(
    `in ${look.language} and ${look.appearance}, a proposed application waits for a yes, and the feed names each one the agent looked at`,
    LIMIT,
    async () => {
      const { others, search, why, birth, first, second } = WORDS[look.language];
      const fit = [
        launch(first, NEW_LINK),
        thread("search", { words: search }),
        thread("read", { threadId: 1 }),
        launch(second),
      ];
      const app = await appIn(`others-${look.language}-${look.appearance}`, look, [
        importTurn(look.language),
        { calls: firstTurnCalls(FORM) },
        { calls: [...fit, ...FIT_TURN.calls] },
        { calls: firstTurnCalls(NEW_LINK).slice(0, 2) },
      ]);
      const { page, say, userData } = app;
      const shot = shotsOf(page, look);
      const before = askedOfNew().length;
      try {
        await importCvs(page);
        const fitted = toFitCard(page, say, { link: FORM, form: FORM });
        const card = await asking(page, say("approval.application"));
        for (const text of [...first, NEW_LINK])
          await shown(card.getByText(text, { exact: true }).first());
        await on(card, say("approval.addApplication"));
        await shot("card");
        await press(card, say("approval.addApplication"));

        const next = cardOf(page).filter({ hasText: second[0] });
        await shown(next, { timeout: STEP_MS });
        await on(next, say("approval.addNothing"));
        const line = feedOf(page).getByText(say("feed.looked"), { exact: true });
        await shown(line);
        for (const [company, role] of others.slice(0, 2)) {
          await shown(feedOf(page).getByText(company).first());
          await shown(feedOf(page).getByText(role).first());
        }
        assert.equal(await feedOf(page).getByText(say("feed.lookedAsks")).count(), 0);
        await shot("looked");
        await press(next, say("approval.addNothing"));
        await fitted;
        assert.deepEqual(await keptAnswers(page), ["allowed", "refused"]);
        await shot("after");

        const told = said(userData, "ac_thread_read");
        assert.ok(told.includes(why[1]) && !told.includes(birth[1]), told);
        assert.match(told, /\\?"leftOut\\?":1/);
        assert.match(said(userData, "ac_thread_launch"), /said no to this application/);
        // Opening an application asks its address whether the job is still open, as for any other.
        assert.equal(askedOfNew().length, before, "adding the job asked its site for something");
        await waitsForContinue(app, say, first[1]);
        await shot("added");
        await page.getByRole("button", { name: say("run.continue"), exact: true }).click();
        await untilKind(page, "step");
        assert.equal(await tabPage(app, NEW_LINK).evaluate(() => location.href), NEW_LINK);
      } finally {
        await app.close();
      }
    },
  );

for (const look of LOOKS.slice(0, 2))
  void test(
    `in ${look.language}, a fill whose agent looked asks before each step, whatever the mode`,
    LIMIT,
    async () => {
      const [, answer] = WORDS[look.language].why;
      const down = {
        name: "ac_browser_act",
        arguments: { action: { kind: "scroll", direction: "down" } },
      };
      const calls = [
        read,
        type("First name *", "Rana"),
        thread("read", { threadId: 1 }),
        down,
        type("Email *", EMAIL),
        type("Why do you want to work at Orchard Lane? *", answer),
      ];
      const turns = turnsIn(look.language, FORM, [{ calls, waits: true }]);
      const app = await appIn(`others-fill-${look.language}`, look, turns);
      const { page, say, userData } = app;
      const valueOf = (field: string) => tabPage(app, FORM).locator(`#${field}`).inputValue();
      try {
        await toFill(page, say, FORM, "approval");
        const card = await asking(page, say("approval.steps"));
        await shown(feedOf(page).getByText(say("feed.lookedAsks"), { exact: true }));
        assert.deepEqual([await valueOf("first_name"), await valueOf("email")], ["Rana", ""]);
        assert.match(said(userData, "ac_browser_act"), /no longer scrolls for you/);
        await on(card, say("approval.allowSteps"));
        await shotsOf(page, look)("fill");
        await press(card, say("approval.allowSteps"));

        const reused = cardOf(page).filter({ hasText: answer });
        await shown(reused, { timeout: STEP_MS });
        assert.deepEqual([await valueOf("email"), await valueOf("question_why")], [EMAIL, ""]);
        await press(reused, say("approval.refuse"));
        await shown(browserBar(page));
        assert.equal(await valueOf("question_why"), "");
      } finally {
        await app.close();
      }
    },
  );

for (const look of LOOKS)
  void test(
    `in ${look.language} and ${look.appearance}, Settings keeps the switch off until the person turns it on`,
    LIMIT,
    async () => {
      const userData = freshFolder(`others-settings-${look.language}-${look.appearance}`);
      const { page, close } = await startApp(userData, look);
      const say = messagesOf(look.language);
      try {
        await openSettings(page, "general");
        const row = page.getByRole("radiogroup", { name: say("settings.others.label") });
        const choice = (name: string) => row.getByRole("radio", { name, exact: true });
        await shown(row);
        assert.equal(await choice(say("settings.others.off")).isChecked(), true);
        await choice(say("settings.others.on")).click();
        await row.scrollIntoViewIfNeeded();
        await shotsOf(page, look)("settings");
        assert.equal(await choice(say("settings.others.on")).isChecked(), true);
        assert.match(
          readFileSync(join(userData, "settings.json"), "utf8"),
          /"looksAtOthers": true/,
        );
      } finally {
        await close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
