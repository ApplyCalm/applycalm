// "Edit from here" while the message box already mentions as much as a message holds, through the
// real app with the scripted stand-in for the agent, in English and in Arabic: what is in the box
// stays, and the box names what found no room. Its pictures are in dist/e2e/edit-from-room.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts edit-from-room
import assert from "node:assert/strict";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { MENTIONS_MOST } from "@applycalm/core/mentions";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { ask, box, feed, inView, isOn } from "./edit-from-steps.ts";
import { attachmentShot, FIT_TURN, fitCard, importTurn } from "./fit-steps.ts";
import { connected, toFitTurn } from "./helper-steps.ts";
import { firstTurnCalls } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/edit-from-room");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const WORDS = {
  en: {
    companies: ["Tern", "Heron", "Plover", "Curlew", "Dunlin", "Lapwing"],
    role: "Mobile Engineer",
    old: "Say it as you did there.",
    answer: "I will say it the same way.",
  },
  ar: {
    companies: ["خطاف", "بلشون", "زقزاق", "كروان", "دريجة", "نورس"],
    role: "مهندس تطبيقات",
    old: "قلها كما قلتها هناك.",
    answer: "سأقولها بالطريقة نفسها.",
  },
} as const;
type Words = (typeof WORDS)[keyof typeof WORDS];

/** One application at each of the companies. */
const seed =
  ({ companies, role: roleTitle }: Words) =>
  async (userData: string) => {
    const folder = join(userData, "workspace");
    mkdirSync(folder);
    const adding = Effect.forEach(companies, (company, index) =>
      addApplication({
        company,
        roleTitle,
        location: null,
        sourceUrl: `https://jobs.example.com/${index + 1}`,
        status: "applied",
      }),
    );
    await Effect.runPromise(Effect.provide(adding, storageLayer(folder)));
  };

const chips = (page: Page) => page.locator("[data-part=draft-mentions] li");

/** Mentions the application at `company` in the box. */
async function mention(page: Page, company: string): Promise<void> {
  await box(page).focus();
  await box(page).press("End");
  await box(page).pressSequentially(`@${company}`);
  await page.locator("[data-part=models]").getByRole("option").getByText(company).click();
  await shown(chips(page).getByText(company));
}

for (const language of ["en", "ar"] as const)
  void test(
    `in ${language}, a mention that finds no room in the box is named, and the box keeps its own`,
    LIMIT,
    async () => {
      const words = WORDS[language];
      const say = messagesOf(language);
      const form = forms.pageUrl("greenhouse");
      const tailor = { name: "ac_resume_propose_diff", arguments: { patches: [] } };
      const app = await connected(
        `edit-from-room-${language}`,
        { language, appearance: "light" },
        [
          importTurn(language),
          { calls: firstTurnCalls(form) },
          FIT_TURN,
          { calls: [tailor], says: words.answer },
        ],
        { seed: seed(words) },
      );
      try {
        const { page } = app;
        const [first, ...others] = words.companies;
        await toFitTurn(page, say, forms.pageUrl("employer"), form);
        const card = await fitCard(page, say);
        await mention(page, first);
        await box(page).pressSequentially(words.old);
        await box(page).press("Enter");
        await card.getByRole("button", { name: say("fit.tailor") }).click();
        await shown(feed(page).getByText(words.answer, { exact: true }), { timeout: STEP_MS });
        await isOn(page, say, words.old);
        await others.reduce(async (before, company) => {
          await before;
          await mention(page, company);
        }, Promise.resolve());
        assert.equal(await chips(page).count(), MENTIONS_MOST);

        const question = await ask(page, say, words.old);
        await question.getByRole("button", { name: say("feed.editFrom") }).click();
        const note = page.locator("[data-part=not-sent]").filter({ hasText: first });
        await shown(note, { timeout: STEP_MS });
        assert.ok((await box(page).inputValue()).endsWith(words.old));
        const kept = await chips(page).allTextContents();
        assert.equal(kept.length, MENTIONS_MOST);
        assert.ok(others.every((company) => kept.some((chip) => chip.includes(company))));
        await setPageSize(page, { width: 960, height: 640 });
        await inView(page, say);
        await attachmentShot(page, join(shots, `${language}.png`));
      } finally {
        await app.close();
      }
    },
  );

void test("the app never came to the front while the tests ran", neverInFront);
