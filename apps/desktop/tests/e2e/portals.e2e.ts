// A government job portal, which the person fills by hand, as the owner chose on 2026-12-25 (PRD,
// Journey C1). The scripted agent names the signs, on the job's page or once it meets the national
// sign-in while it fills, and the person can change their mind either way. The portal is a made-up
// page in five languages on the tests' own server: no real portal opens here. It keeps pictures in
// apps/desktop/dist/e2e/portals.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts portals
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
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
import { appWith, attachmentShot, FIT_TURN, fitCard, importCvs, importTurn } from "./fit-steps.ts";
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
const readTurn = (language: Language, link: string) => ({
  calls: [
    { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } },
    read,
    { name: "ac_job_record", arguments: JOB },
    {
      name: "ac_route_propose",
      arguments: { kind: "employer_site", url: link, evidence: WORDS[language].evidence },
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
  await shown(card.getByText(say("site.portalCheck"), { exact: true }));
  return card;
}

/** The button beside the answered line of the portal, which gives the other way to apply. */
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

/** Takes the card's picture in the test's window and in the smallest one, then gives its size back. */
async function pictured(page: Page, look: string) {
  await page.screenshot({ path: join(shots, `${look}-card.png`) });
  await setPageSize(page, { width: 960, height: 640 });
  await attachmentShot(page, join(shots, `${look}-card-960.png`));
  await setPageSize(page, { width: 1280, height: 768 });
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
    `in ${language} and ${appearance}, a portal is the person's to fill with the CV and answers, and they can change that both ways`,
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
          { calls: [read, handoff("government_portal", words.signIn)] },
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
        await pictured(page, look);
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

        const toAgent = changeTo(page, say("site.portalToAgent"));
        await toAgent.scrollIntoViewIfNeeded();
        await shown(toAgent, { timeout: STEP_MS });
        await page.screenshot({ path: join(shots, `${look}-by-hand.png`) });
        await toAgent.click();
        await untilKind(page, "handoff");
        await untilEnded(page, "ended");
        await shown(page.getByText(words.signIn, { exact: true }), { timeout: STEP_MS });
        // The person said who fills it, so the sign-in raises no second question.
        assert.equal(await page.getByText(say("site.portalQuestion")).count(), 0);
        const toPerson = changeTo(page, say("site.boardReject"));
        await shown(toPerson, { timeout: STEP_MS });
        await page.screenshot({ path: join(shots, `${look}-agent-fills.png`) });
        const turns = (await runsShown(page)).length;
        await toPerson.click();
        await untilStatus(page, "ready");
        await shown(toAgent, { timeout: STEP_MS });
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
        const [, met, later] = heard(userData, "ac_browser_snapshot").map((one) =>
          JSON.stringify(one),
        );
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
  "a yes at the portal's sign-in waits for the person's Hand back, then the agent fills the form",
  LIMIT,
  async () => {
    const form = wall("en");
    const ready = "I filled your name. Read the form, then press Submit application.";
    const app = await appWith(
      "portals-yes",
      "en",
      turnsIn("en", form, [
        { calls: [read, handoff("government_portal", WORDS.en.signIn)] },
        { calls: [read, type("Full name", "Rana Example"), handoff("ready_to_submit", ready)] },
      ]),
    );
    const say = messagesOf("en");
    const before = submits();
    try {
      const { page } = app;
      await toFill(page, say, form, "handoff");
      await untilEnded(page, "ended");
      const card = await portalCard(page, say);
      const turns = (await runsShown(page)).length;
      await card.getByRole("button", { name: say("site.boardConfirm") }).click();
      const back = browserBar(page).getByRole("button", { name: say("browser.handBack") });
      await shown(back, { timeout: STEP_MS });
      assert.equal((await runsShown(page)).length, turns);
      const tab = tabPage(app, form);
      await tab
        .getByRole("button", { name: "Sign in with your national digital identity" })
        .click();
      await back.click();
      await shown(page.getByText(ready, { exact: true }), { timeout: STEP_MS });
      assert.equal(await tab.getByLabel("Full name").inputValue(), "Rana Example");
      assert.equal(submits(), before, "The portal got an application the person did not send");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
