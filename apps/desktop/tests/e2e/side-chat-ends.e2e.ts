// How the questions of a side chat end and what a delete leaves (docs/ARCHITECTURE.md §3.7), beside
// an application that waits for the person: a failed answer, a provider nobody said yes to, a long
// answer, a named model in the smallest window, and what the person writes while a delete still
// waits for an agent to end. The agents are scripted. It keeps pictures in
// apps/desktop/dist/e2e/side-chat-ends.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts side-chat-ends
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, shown, STEP_MS, watchFront } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { connected } from "./helper-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { asked, gone, hasKeys, side, sideButton, sideField, sideNamed } from "./side-chat-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/e2e/side-chat-ends");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const ASKS = { calls: firstTurnCalls(FORM) };
const picture = (page: Page, file: string) => attachmentShot(page, join(shots, `${file}.png`));

// Made-up data only (AGENTS.md, rule 8).
const WORDS = {
  en: {
    first: "What do people in this role do all day?",
    second: "Where would I sit?",
    third: "How do I explain a gap of a year?",
    fourth: "What should I ask them?",
    long: [
      "Name the year, say what filled it, then go back to the work.",
      "Start with one plain sentence, such as “In 2024 I cared for a relative.” You owe nobody more detail than that, and a calm sentence reads better than an apology.",
      "Then say what you kept up. A course, a volunteer shift or a small project all count, as long as they are true.",
      "- Leave the gap in your CV. A date that does not add up raises more questions than a gap.",
      "- Keep the same words in the form and in the interview.",
      "End on why this work suits you now, so the talk goes back to the role.",
    ].join("\n\n"),
  },
  ar: {
    first: "ماذا يفعل من يعمل في هذا الدور طوال اليوم؟",
    second: "أين سيكون مكان عملي؟",
    third: "كيف أشرح انقطاعًا دام سنة؟",
    fourth: "ماذا أسألهم؟",
    long: [
      "اذكر السنة، وقل كيف قضيتها، ثم عد إلى الحديث عن العمل.",
      "ابدأ بجملة واحدة واضحة مثل «في عام 2024 اعتنيت بأحد أقاربي». لا أحد يحتاج إلى تفاصيل أكثر من ذلك، والجملة الهادئة أفضل من الاعتذار.",
      "ثم اذكر ما واصلت فعله. تُحسب الدورة التدريبية والعمل التطوعي والمشروع الصغير ما دامت صحيحة.",
      "- اترك الانقطاع ظاهرًا في سيرتك الذاتية. التاريخ غير المتسق يثير أسئلة أكثر من الانقطاع.",
      "- استخدم الكلمات نفسها في النموذج وفي المقابلة.",
      "اختم بسبب ملاءمة هذا العمل لك الآن، فيعود الحديث إلى الوظيفة.",
    ].join("\n\n"),
  },
} as const;

async function ask(page: Page, text: string) {
  await sideField(page).fill(text);
  await sideField(page).press("Enter");
  return asked(page, text);
}

/** The palette over the side chat gives the keys back to its field. */
async function paletteOver(page: Page): Promise<void> {
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.locator("[role=dialog]:not([data-page-window]) [role=combobox]");
  await shown(search);
  await search.press("Escape");
  await shown(search, gone);
  await hasKeys(page, "side-composer");
}

for (const language of ["en", "ar"] as const)
  for (const appearance of ["light", "dark"] as const) {
    const at = `${language}-${appearance}`;
    const [say, words] = [messagesOf(language), WORDS[language]];
    void test(
      `in ${at}, the side chat says why a question got no answer, and holds a long one`,
      LIMIT,
      async () => {
        const app = await connected(`side-ends-${at}`, { language, appearance }, [
          ASKS,
          { calls: [], failsWith: "The provider is busy." },
          { calls: [], unconfirmedService: "Amazon Bedrock" },
          { calls: [], says: words.long },
        ]);
        try {
          const { page } = app;
          await send(page, say, LINK);
          await siteCard(page, say, FORM);
          await sideButton(page).click();
          const first = await ask(page, words.first);
          await shown(first.getByText(say("feed.helper.noAnswer"), { exact: true }), {
            timeout: STEP_MS,
          });
          const second = await ask(page, words.second);
          await shown(second.getByText(say("side.providerUnconfirmed"), { exact: true }), {
            timeout: STEP_MS,
          });
          await picture(page, `${at}-failed`);
          const third = await ask(page, words.third);
          await shown(third.getByText(words.long.split("\n").at(-1) ?? "", { exact: false }), {
            timeout: STEP_MS,
          });
          await picture(page, `${at}-long`);
          await paletteOver(page);
          await setPageSize(page, { width: 960, height: 640 });
          await sideField(page).pressSequentially("@haiku");
          const models = page.getByRole("listbox", { name: say("composer.askModels") });
          await shown(models.getByRole("option").filter({ hasText: "Haiku" }));
          await sideField(page).press("Enter");
          await sideField(page).pressSequentially(words.fourth);
          await shown(side(page).locator("[data-part=asked-model]"));
          await shown(side(page).getByText(say("side.waits"), { exact: true }));
          await picture(page, `${at}-waits`);
        } finally {
          await app.close();
        }
      },
    );
  }

/** Presses "Delete side chat" and says yes. */
async function deletes(page: Page, say: Say): Promise<void> {
  await sideNamed(page, say, "side.deleteChat").click();
  const question = page.getByRole("alertdialog");
  await question.getByRole("button", { name: say("side.delete"), exact: true }).click();
  await shown(question, gone);
}

void test(
  "what the person writes while a side chat is being deleted waits and stays",
  LIMIT,
  async () => {
    const [say, words] = [messagesOf("en"), WORDS.en];
    const ends = join(freshFolder("side-ends-cue"), "ends");
    const app = await connected("side-ends-delete", { language: "en", appearance: "light" }, [
      ASKS,
      // Its agent takes a while to exit once it is told to stop.
      { calls: [], waits: true, stopsWhen: ends },
      { calls: [], says: "Beside the map team." },
    ]);
    try {
      const { page } = app;
      await send(page, say, LINK);
      await siteCard(page, say, FORM);
      await sideButton(page).click();
      const first = await ask(page, words.first);
      await shown(first.getByText(say("side.working"), { exact: true }), { timeout: STEP_MS });
      await deletes(page, say);
      await hasKeys(page, "side-composer");
      // The delete waits for the agent, whose question stands as at work until it has exited.
      await ask(page, words.second);
      await shown(side(page).getByText(say("side.busy"), { exact: true }));
      writeFileSync(ends, "");
      await shown(side(page), gone);
      await hasKeys(page, "composer");
      assert.deepEqual(
        await page.evaluate((id) => window.applycalm.sideChat(id), shownId(page)),
        [],
      );
      await sideButton(page).click();
      assert.equal(await sideField(page).inputValue(), words.second);
      assert.equal(await side(page).getByRole("alert").innerText(), "");
      await sideField(page).press("Enter");
      const second = asked(page, words.second);
      await shown(second.getByText("Beside the map team."), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
