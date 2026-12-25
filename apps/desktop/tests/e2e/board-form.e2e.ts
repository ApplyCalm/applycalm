// A job board's own form, filled with the person's yes, as the owner chose on 2026-12-22 (PRD,
// Journey C1). The person signs in and presses Easy Apply and Submit themselves in ApplyCalm's tab,
// and the agent fills between. The board is a made-up page on the tests' own server: no real board
// opens here. It keeps pictures in apps/desktop/dist/e2e/board-form.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts board-form
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, type RunningApp, shown, STEP_MS, watchFront } from "./app.ts";
import {
  browserBar,
  click,
  handoff,
  read,
  SUMMARY,
  tabPage,
  TAILOR_TURN,
  type,
  untilEnded,
  upload,
} from "./fill-steps.ts";
import { appWith, FIT_TURN, fitCard, importCvs, importTurn } from "./fit-steps.ts";
import { endings, heard, JOB, kindsShown, send, toldData, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "dist",
  "e2e",
  "board-form",
);
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const BOARD = forms.pageUrl("board-posting");
const OPEN_BOARD = `${BOARD}?open`;
const WORDS = {
  en: {
    signIn: "This board shows the job once you sign in. Sign in, then press Hand back.",
    evidence: "The board takes the application itself, with Easy Apply.",
    press: "Press Easy Apply in the browser, then press Hand back, and I will fill the form.",
    ready: "I filled your name and employer and attached your CV. Read it, then press Submit.",
    note: "Attach resume.pdf when you apply on the board.",
  },
  ar: {
    signIn: "يعرض هذا الموقع الوظيفة بعد تسجيل الدخول. سجّل الدخول ثم أعد التحكم للوكيل.",
    evidence: "يستقبل الموقع الطلب بنفسه عبر زر Easy Apply.",
    press: "اضغط Easy Apply في المتصفح ثم أعد التحكم للوكيل لأملأ النموذج.",
    ready: "ملأت اسمك وجهة عملك وأرفقت سيرتك. راجع النموذج ثم اضغط إرسال.",
    note: "أرفق resume.pdf عندما تقدّم على الموقع.",
  },
};
type Language = keyof typeof WORDS;

const toJob = { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } };
/** The turn that reads the job at `link` on the board and asks about the board's own form. */
const readTurn = (language: Language, link: string) => ({
  calls: [
    toJob,
    read,
    { name: "ac_job_record", arguments: JOB },
    {
      name: "ac_route_propose",
      arguments: { kind: "board_form", url: link, evidence: WORDS[language].evidence },
    },
    { name: "ac_site_confirm", arguments: { domain: new URL(link).hostname } },
  ],
});

/** The card that asks whether to fill the form on the board at `link`. */
async function boardCard(page: Page, say: Say, link: string) {
  const card = page.locator("article").filter({ hasText: say("site.boardQuestion") });
  const { host, pathname } = new URL(link);
  await shown(card.getByText(`${host}${pathname}`), { timeout: STEP_MS });
  await shown(card.getByText(say("site.board"), { exact: true }));
  await shown(card.getByText(say("site.boardRisk"), { exact: true }));
  return card;
}

/** Presses Hand back once the page offers it. */
async function handBack(page: Page, say: Say) {
  const button = browserBar(page).getByRole("button", { name: say("browser.handBack") });
  await shown(button, { timeout: STEP_MS });
  await button.click();
}

const submits = () => forms.requests.filter(({ submit }) => submit).length;

/** The person signs in on the board, in ApplyCalm's own tab, once the agent hands it over. */
async function signIn(app: RunningApp, say: Say) {
  const { page } = app;
  await untilEnded(page, "ended");
  assert.equal(await page.getByRole("button", { name: say("run.tryAgain") }).count(), 0);
  const tab = tabPage(app, BOARD);
  await tab.getByLabel("Email").fill("rana@example.com");
  await tab.getByLabel("Password").fill("made-up-password");
  await tab.getByRole("button", { name: "Sign in" }).click();
  await shown(tab.getByRole("button", { name: "Easy Apply" }), { timeout: STEP_MS });
  await handBack(page, say);
}

/** From the fit card to the CV the person approves, whose approval starts the turn after it. */
async function approve(page: Page, say: Say) {
  const fit = await fitCard(page, say);
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
  const feed = page.locator("[data-part=feed]");
  await feed.getByRole("button", { name: say("workspace.approveCv") }).click();
}

/** Waits until the feed shows the agent's `words`. */
const said = (page: Page, words: string) =>
  shown(page.locator("[data-part=feed]").getByText(words, { exact: true }), { timeout: STEP_MS });

/** The turn that hands the board's own button over, and the one that fills the form it opened. */
const fillTurns = (language: Language) => [
  // The agent tries the board's button once, which ApplyCalm refuses, then asks the person.
  { calls: [read, click("Easy Apply"), handoff("button_needs_human", WORDS[language].press)] },
  {
    calls: [
      read,
      type("Full name", "Rana Example"),
      click("Next"),
      read,
      upload("Resume", "resume.pdf"),
      type("Current employer", "Lumen Atlas"),
      click("Next"),
      read,
      click("Submit application"),
      handoff("ready_to_submit", WORDS[language].ready),
    ],
  },
];

const journeys = [
  ["en", "light"],
  ["ar", "dark"],
] as const;
for (const [language, appearance] of journeys)
  void test(
    `in ${language}, a job behind a board's sign-in is read and its form filled up to Submit, which the person presses`,
    LIMIT,
    async () => {
      const words = WORDS[language];
      const app = await appWith(
        `board-form-${language}`,
        language,
        [
          importTurn(language),
          { calls: [toJob, read, handoff("login_required", words.signIn), read] },
          readTurn(language, BOARD),
          FIT_TURN,
          TAILOR_TURN,
          ...fillTurns(language),
        ],
        appearance,
      );
      const say = messagesOf(language);
      const before = submits();
      try {
        const { page, userData } = app;
        await importCvs(page);
        await send(page, say, BOARD);
        await said(page, words.signIn);
        const where = page
          .locator("[data-part=feed] p")
          .filter({ hasText: say("feed.signInSite") });
        await shown(where.getByText(new URL(BOARD).host, { exact: true }));
        await shown(where.getByText(say("feed.signInNext"), { exact: true }));
        await page.screenshot({ path: join(shots, `${language}-sign-in.png`) });
        await signIn(app, say);
        const card = await boardCard(page, say, BOARD);
        await page.screenshot({ path: join(shots, `${language}-asks.png`) });
        // The read the agent asked for after its handoff gave it nothing of the person's page.
        const reads = heard(userData, "ac_browser_snapshot").map((one) => JSON.stringify(one));
        assert.match(reads[1] ?? "", /The tab is the person's now/);
        assert.match(toldData(userData).at(-1) ?? "", /"handedBack":true/);
        await card.getByRole("button", { name: say("site.boardConfirm") }).click();
        await approve(page, say);
        await said(page, words.press);
        assert.match(toldData(userData).at(-1) ?? "", /"board":true/);
        const tab = tabPage(app, BOARD);
        assert.equal(await tab.getByRole("dialog").count(), 0);
        await untilEnded(page, "ended");
        await tab.getByRole("button", { name: "Easy Apply" }).click();
        await handBack(page, say);
        await said(page, words.ready);
        await untilEnded(page, "ended");
        const ready = page.locator("article").filter({ hasText: say("ready.filled") });
        await shown(ready, { timeout: STEP_MS });
        await page.screenshot({ path: join(shots, `${language}-ready.png`) });
        const review = await tab.locator("#review").innerText();
        for (const value of ["Rana Example", "resume.pdf", "Lumen Atlas"])
          assert.ok(review.includes(value), review);
        assert.equal(submits(), before, "The board got an application the person did not send");
        await tab.getByRole("button", { name: "Submit application" }).click();
        await shown(tab.getByText("Application received").first(), { timeout: STEP_MS });
        assert.equal(submits(), before + 1);
      } finally {
        await app.close();
      }
    },
  );

const looks = [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const;
for (const [language, appearance] of looks)
  void test(
    `in ${language} and ${appearance}, a no to the board goes on to the CV and the pack, and nothing is filled there`,
    LIMIT,
    async () => {
      const name = `${language}-${appearance}`;
      const pack = { answers: [], note: WORDS[language].note };
      const app = await appWith(
        `board-form-no-${name}`,
        language,
        [
          importTurn(language),
          readTurn(language, OPEN_BOARD),
          FIT_TURN,
          TAILOR_TURN,
          { calls: [{ name: "ac_pack_prepare", arguments: pack }] },
        ],
        appearance,
      );
      const say = messagesOf(language);
      const before = submits();
      try {
        const { page, userData } = app;
        await importCvs(page);
        await send(page, say, OPEN_BOARD);
        const card = await boardCard(page, say, OPEN_BOARD);
        await page.screenshot({ path: join(shots, `${name}-card.png`) });
        await card.getByRole("button", { name: say("site.boardReject") }).click();
        await approve(page, say);
        await untilKind(page, "pack");
        await shown(page.locator('[data-part="pack-card"]'), { timeout: STEP_MS });
        await shown(page.getByText(say("site.boardRefused"), { exact: true }));
        await page.locator('[data-part="pack-card"]').scrollIntoViewIfNeeded();
        await page.screenshot({ path: join(shots, `${name}-pack.png`) });
        // One turn read the board, and none looked for another site or filled a field.
        assert.equal(heard(userData, "ac_browser_navigate").length, 1);
        assert.deepEqual(heard(userData, "ac_browser_act"), []);
        const kinds = await kindsShown(page);
        assert.ok(!kinds.includes("filled") && !kinds.includes("handoff"), kinds.join());
        assert.ok((await endings(page)).every((end) => end === "ended" || end === "working"));
        assert.equal(submits(), before);
      } finally {
        await app.close();
      }
    },
  );

void test(
  "a yes to a board fills nothing on the employer's site its Apply leads to",
  LIMIT,
  async () => {
    const link = `${OPEN_BOARD}&leaves`;
    const press = "Press Apply on the employer's site, then press Hand back.";
    const elsewhere = "This form is on another site. Fill it yourself, or give me its link.";
    const app = await appWith("board-form-leaves", "en", [
      importTurn("en"),
      readTurn("en", link),
      FIT_TURN,
      TAILOR_TURN,
      { calls: [read, handoff("button_needs_human", press)] },
      { calls: [read, type("First name *", "Rana"), handoff("site_not_confirmed", elsewhere)] },
    ]);
    const say = messagesOf("en");
    const before = submits();
    try {
      const { page, userData } = app;
      await importCvs(page);
      await send(page, say, link);
      const card = await boardCard(page, say, link);
      await card.getByRole("button", { name: say("site.boardConfirm") }).click();
      await approve(page, say);
      await said(page, press);
      await untilEnded(page, "ended");
      const form = new URL("/greenhouse", BOARD);
      form.hostname = "localhost";
      const tab = tabPage(app, link);
      await tab.getByRole("link", { name: "Apply on the employer's site" }).click();
      await shown(tab.locator("#first_name"), { timeout: STEP_MS });
      await handBack(page, say);
      await said(page, elsewhere);
      assert.match(
        JSON.stringify(heard(userData, "ac_browser_act")),
        /site the person has not confirmed/,
      );
      assert.equal(await tabPage(app, form.href).locator("#first_name").inputValue(), "");
      assert.equal(submits(), before);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
