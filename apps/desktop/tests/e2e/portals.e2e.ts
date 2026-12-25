// A government job portal, which the person fills by hand, as the owner chose on 2026-12-25 (PRD,
// Journey C1). The scripted agent names the signs, on the job's page or once it meets the national
// sign-in while it fills, and the person can say that the site is no portal. The portal is a
// made-up page in five languages on the tests' own server: no real portal opens here. It keeps
// pictures in apps/desktop/dist/e2e/portals.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts portals
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import {
  browserBar,
  handoff,
  read,
  SUMMARY,
  tabPage,
  TAILOR_TURN,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import {
  appWith,
  assertFromStart,
  attachmentShot,
  FIT_TURN,
  fitCard,
  importCvs,
  importTurn,
} from "./fit-steps.ts";
import { heard, JOB, kindsShown, runsShown, send, shownId, untilKind } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "..", "..", "dist", "e2e", "portals");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const PORTAL = forms.pageUrl("portal");
const WORDS = {
  en: {
    evidence: "The state's job portal, where you apply with a national digital identity.",
    signIn: "This portal lets people in only with a national digital identity.",
    note: "Attach resume.pdf when you fill the form on the portal.",
    question: "Why do you want this job?",
    answer: "I built the map renderers couriers read at Lumen Atlas.",
  },
  ar: {
    evidence: "بوابة وظائف الدولة، والتقديم فيها بهوية رقمية وطنية.",
    signIn: "لا تسمح هذه البوابة بالدخول إلا بهوية رقمية وطنية.",
    note: "أرفق resume.pdf عندما تملأ النموذج على البوابة.",
    question: "لماذا تريد هذه الوظيفة؟",
    answer: "بنيت خرائط يقرؤها سائقو التوصيل في Lumen Atlas.",
  },
};
type Language = keyof typeof WORDS;

/** The turn that reads the job on the portal and asks about it with the sign the page shows. */
const readTurn = (language: Language, link: string, kind = "employer_site") => ({
  calls: [
    { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } },
    read,
    { name: "ac_job_record", arguments: JOB },
    {
      name: "ac_route_propose",
      arguments: { kind, url: link, evidence: WORDS[language].evidence },
    },
    {
      name: "ac_site_confirm",
      arguments: { domain: new URL(link).hostname, portalSigns: ["national_sign_in"] },
    },
  ],
});
const packTurn = ({ question, answer, note }: (typeof WORDS)[Language]) => ({
  calls: [{ name: "ac_pack_prepare", arguments: { answers: [{ question, answer }], note } }],
});

/** The card that asks who fills the portal, with why the person does. */
async function portalCard(page: Page, say: Say) {
  const card = page.locator("article").filter({ hasText: say("site.portalQuestion") });
  await shown(card.getByText(say("site.portal"), { exact: true }), { timeout: STEP_MS });
  await shown(card.getByText(say("site.portalNotOneHint"), { exact: true }));
  return card;
}

/** The answered line of the portal's card, which names the whole host beside `words`. */
async function answeredLine(page: Page, words: string) {
  const feed = page.locator("[data-part=feed]");
  const line = feed.locator("div").filter({ has: page.getByText(words, { exact: true }) });
  const host = line.last().getByText(new URL(PORTAL).hostname, { exact: true });
  await shown(host, { timeout: STEP_MS });
  assert.ok(await host.evaluate((element) => element.scrollWidth <= element.clientWidth + 1));
}

/** The button beside the answered line, which says the other of the site. */
const changeTo = (page: Page, name: string) =>
  page.locator("[data-part=feed]").getByRole("button", { name, exact: true });

/** The status the application the page shows has now. */
const statusNow = async (page: Page) => {
  const { application } = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
  return application.status;
};

/** Reads the application's status until it is `status`. */
async function untilStatus(page: Page, status: string): Promise<void> {
  const deadline = Date.now() + STEP_MS;
  while ((await statusNow(page)) !== status)
    if (Date.now() > deadline) throw new Error(`The application did not become ${status} in time`);
}

const submits = () => forms.requests.filter(({ submit }) => submit).length;

const SMALLEST = { width: 960, height: 640 };
const WINDOW = { width: 1280, height: 768 };

/** Fails when a part of `card` shows behind Scroll to end, which lies over the feed. */
async function assertClear(card: Locator, toEnd: string) {
  const behind = await card.evaluate((article, name) => {
    const pill = [...document.querySelectorAll("button")].find((one) => one.textContent === name);
    if (pill === undefined) return false;
    const { left, right, top, bottom } = pill.getBoundingClientRect();
    return [left + 1, (left + right) / 2, right - 1].some((x) =>
      [top + 1, bottom - 1].some((y) =>
        document.elementsFromPoint(x, y).some((one) => article.contains(one)),
      ),
    );
  }, toEnd);
  assert.equal(behind, false, "the card shows behind Scroll to end");
}

/** Takes the pictures of a card that waits, which each window shows from its start by itself. */
async function picturedCard(page: Page, say: Say, name: string, card: Locator) {
  for (const [size, file] of [
    [WINDOW, name],
    [SMALLEST, `${name}-960`],
  ] as const) {
    await setPageSize(page, size);
    await shown(card);
    await assertFromStart(card);
    await assertClear(card, say("feed.toEnd"));
    await attachmentShot(page, join(shots, `${file}.png`));
  }
  await setPageSize(page, WINDOW);
}

/** Takes the page's picture in the test's window and in the smallest one, with `part` in view. */
async function pictured(page: Page, name: string, part: Locator) {
  await part.scrollIntoViewIfNeeded();
  await shown(part, { timeout: STEP_MS });
  await page.screenshot({ path: join(shots, `${name}.png`) });
  await setPageSize(page, SMALLEST);
  await part.scrollIntoViewIfNeeded();
  await attachmentShot(page, join(shots, `${name}-960.png`));
  await setPageSize(page, WINDOW);
}

/** Waits until the server answered `count` of the agent's reads of the page, and gives them. */
async function untilRead(page: Page, userData: string, count: number): Promise<string[]> {
  const deadline = Date.now() + STEP_MS;
  const look = async (): Promise<string[]> => {
    const reads = heard(userData, "ac_browser_snapshot").map((one) => JSON.stringify(one));
    if (reads.length >= count) return reads;
    if (Date.now() > deadline) throw new Error(`The agent did not read ${count} times in time`);
    // Asks the page, so the look gives way to the app meanwhile.
    await runsShown(page);
    return look();
  };
  return look();
}

async function approve(page: Page, say: Say) {
  const fit = await fitCard(page, say);
  await fit.getByRole("button", { name: say("fit.tailor") }).click({ timeout: STEP_MS });
  await shown(page.getByText(SUMMARY), { timeout: STEP_MS });
  const feed = page.locator("[data-part=feed]");
  await feed.getByRole("button", { name: say("workspace.approveCv") }).click();
}

const looks = [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const;
for (const [language, appearance] of looks)
  void test(
    `in ${language} and ${appearance}, a portal is the person's to fill with the CV and answers, and they can say that the site is none`,
    LIMIT,
    async () => {
      const look = `${language}-${appearance}`;
      const words = WORDS[language];
      const link = `${PORTAL}?lang=${language}`;
      const app = await appWith(
        `portals-${look}`,
        language,
        [
          importTurn(language),
          readTurn(language, link),
          FIT_TURN,
          TAILOR_TURN,
          packTurn(words),
          { calls: [read, handoff("login_required", words.signIn)] },
        ],
        appearance,
      );
      const say = messagesOf(language);
      const before = submits();
      try {
        const { page, userData } = app;
        await importCvs(page);
        await send(page, say, link);
        const card = await portalCard(page, say);
        const facts = page.getByLabel(say("workspace.facts"), { exact: true });
        await shown(facts.getByText(say("route.portal"), { exact: true }));
        await picturedCard(page, say, `${look}-card`, card);
        await card.getByRole("button", { name: say("site.boardReject") }).click();
        await approve(page, say);
        await untilKind(page, "pack");
        const pack = page.locator('[data-part="pack-card"]');
        await shown(pack.getByText(words.answer), { timeout: STEP_MS });
        await untilStatus(page, "ready");
        await page.screenshot({ path: join(shots, `${look}-pack.png`) });
        // Nothing was typed or chosen on the portal, and nobody was asked to sign in for the agent.
        assert.deepEqual(heard(userData, "ac_browser_act"), []);
        assert.ok(!(await kindsShown(page)).includes("handoff"));

        const notOne = changeTo(page, say("site.portalNotOne"));
        await answeredLine(page, say("site.boardRefused"));
        await pictured(page, `${look}-by-hand`, notOne);
        await notOne.click();
        await untilKind(page, "handoff");
        await untilEnded(page, "ended");
        await shown(page.getByText(words.signIn, { exact: true }), { timeout: STEP_MS });
        await shown(facts.getByText(say("route.site"), { exact: true }), { timeout: STEP_MS });
        const myself = changeTo(page, say("site.boardReject"));
        await answeredLine(page, say("site.portalNone"));
        await pictured(page, `${look}-not-a-portal`, myself);
        const turns = (await runsShown(page)).length;
        await myself.click();
        await untilStatus(page, "ready");
        await shown(notOne, { timeout: STEP_MS });
        assert.equal((await runsShown(page)).length, turns);
        assert.deepEqual(heard(userData, "ac_browser_act"), []);
        assert.equal(submits(), before);
      } finally {
        await app.close();
      }
    },
  );

const wall = (lang: string, more = "") => `${PORTAL}?lang=${lang}&apply${more}`;
/** What the portal's page says of the way in, in three languages the interface has not. */
const SIGNS = [
  ["es", wall("es"), "Entrar con la identidad digital nacional"],
  ["hi", wall("hi", "&number"), "राष्ट्रीय पहचान संख्या"],
  ["ja", wall("ja"), "国民デジタルIDでログイン"],
] as const;

for (const [lang, form, sign] of SIGNS)
  void test(
    `a portal in ${lang} whose way in the agent meets while it fills is the person's from there`,
    LIMIT,
    async () => {
      const words = WORDS.en;
      const app = await appWith(
        `portals-${lang}`,
        "en",
        turnsIn("en", form, [
          { calls: [read, handoff("government_portal", words.signIn), read] },
          packTurn(words),
        ]),
      );
      const say = messagesOf("en");
      try {
        const { page, userData } = app;
        await toFill(page, say, form, "handoff");
        const card = await portalCard(page, say);
        // The card comes before the agent's next read, so the third one can still be on its way.
        const [, met, later] = await untilRead(page, userData, 3);
        assert.ok(met?.includes(sign), met);
        // From the handoff on the tab is the person's, and the agent reads none of it.
        assert.match(later ?? "", /The tab is the person's now/);
        await page.screenshot({ path: join(shots, `${lang}-met.png`) });
        await card.getByRole("button", { name: say("site.boardReject") }).click();
        await untilKind(page, "pack");
        await untilStatus(page, "ready");
        assert.deepEqual(heard(userData, "ac_browser_act"), []);
      } finally {
        await app.close();
      }
    },
  );

void test(
  "a sign-in the agent takes for a portal's again asks nothing more once the person said it is none",
  LIMIT,
  async () => {
    const link = `${PORTAL}?lang=en`;
    const again = { calls: [read, handoff("government_portal", WORDS.en.signIn)] };
    const turns = [importTurn("en"), readTurn("en", link), FIT_TURN, TAILOR_TURN, again];
    const app = await appWith("portals-again", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      await send(page, say, link);
      const card = await portalCard(page, say);
      await card.getByRole("button", { name: say("site.portalNotOne") }).click();
      await approve(page, say);
      await untilKind(page, "handoff");
      await untilEnded(page, "ended");
      await shown(page.getByText(WORDS.en.signIn, { exact: true }), { timeout: STEP_MS });
      assert.equal(await page.getByText(say("site.portalQuestion")).count(), 0);
      assert.equal((await kindsShown(page)).filter((kind) => kind === "site").length, 1);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a job board the agent takes for a portal asks with the board's own warning before the agent goes on",
  LIMIT,
  async () => {
    const link = `${PORTAL}?lang=en`;
    const turns = [importTurn("en"), readTurn("en", link, "board_form"), FIT_TURN];
    const app = await appWith("portals-board", "en", turns);
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      await send(page, say, link);
      const card = page.locator("article").filter({ hasText: say("site.portalQuestion") });
      await shown(card, { timeout: STEP_MS });
      // The board's card says what follows, so this one promises no fill as on an employer's site.
      assert.equal(await card.getByText(say("site.portalNotOneHint")).count(), 0);
      await untilEnded(page, "ended");
      const before = (await runsShown(page)).length;
      await card.getByRole("button", { name: say("site.portalNotOne") }).click();
      const board = page.locator("article").filter({ hasText: say("site.boardQuestion") });
      await shown(board.getByText(say("site.boardRisk"), { exact: true }), { timeout: STEP_MS });
      assert.equal((await runsShown(page)).length, before);
      await board.getByRole("button", { name: say("site.boardConfirm") }).click();
      await fitCard(page, say);
      const facts = page.getByLabel(say("workspace.facts"), { exact: true });
      await shown(facts.getByText(say("route.board"), { exact: true }));
    } finally {
      await app.close();
    }
  },
);

void test(
  "a site the person says is no portal waits at its sign-in for Hand back, then the agent fills it",
  LIMIT,
  async () => {
    const form = wall("en");
    const ready = "I filled your name. Read the form, then press Submit application.";
    const app = await appWith(
      "portals-none",
      "en",
      turnsIn("en", form, [
        { calls: [read, handoff("government_portal", WORDS.en.signIn)] },
        { calls: [read, type("Full name", "Rana Example"), handoff("ready_to_submit", ready)] },
      ]),
    );
    const say = messagesOf("en");
    const before = submits();
    try {
      const { page, userData } = app;
      await toFill(page, say, form, "handoff");
      await untilEnded(page, "ended");
      const card = await portalCard(page, say);
      const turns = (await runsShown(page)).length;
      await card.getByRole("button", { name: say("site.portalNotOne") }).click();
      const back = browserBar(page).getByRole("button", { name: say("browser.handBack") });
      await shown(back, { timeout: STEP_MS });
      assert.equal((await runsShown(page)).length, turns);
      const tab = tabPage(app, form);
      await tab
        .getByRole("button", { name: "Sign in with your national digital identity" })
        .click();
      const handed = new Date().toISOString();
      await back.click();
      await shown(page.getByText(ready, { exact: true }), { timeout: STEP_MS });
      await untilEnded(page, "ended");
      // One turn filled the form, and it started after the person handed the tab back.
      const runs = await runsShown(page);
      assert.equal(runs.length, turns + 1);
      assert.equal(runs.at(-2)?.events.at(-1)?.kind, "siteAnswer");
      assert.ok((runs.at(-1)?.startedAt ?? "") >= handed, "The fill began before Hand back");
      assert.equal(heard(userData, "ac_browser_act").length, 1);
      assert.equal(await tab.getByLabel("Full name").inputValue(), "Rana Example");
      assert.equal(submits(), before, "The portal got an application the person did not send");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
