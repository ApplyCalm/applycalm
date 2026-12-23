// How a permission card behaves as it comes, scrolls and goes (ARCHITECTURE §3.3), beside what each
// asks and answers in approvals.e2e.ts. Codex is scripted. Pictures in dist/e2e/approvals.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { assertNoErrorsLogged, freshFolder, LIMIT, shown, STEP_MS, watchFront } from "./app.ts";
import {
  ARABIC,
  COMMAND,
  FILES,
  QUESTIONS,
  SCROLLS,
  SECRET,
  SITE,
  TYPES,
} from "./approval-asks.ts";
import {
  askedApp,
  asking,
  belowIn,
  cardOf,
  closeForms,
  type Look,
  press,
  type Shot,
  shotsOf,
} from "./approval-steps.ts";
import { fitCard } from "./fit-steps.ts";
import { heard } from "./job-steps.ts";
import type { Say } from "./messages.ts";

const neverInFront = watchFront();
after(closeForms);

async function answerScrolls(page: Page, say: Say, shot: Shot) {
  const card = await asking(page, say("approval.command"));
  const box = card.getByRole("region", { name: say("approval.commandLabel") });
  await shown(card.getByText(say("approval.moreBelow"), { exact: true }));
  await shot("scrolls");
  await box.evaluate((area) => area.scrollTo({ top: 40 }));
  await shown(card.getByText(say("approval.moreBoth"), { exact: true }));
  await box.evaluate((area) => area.scrollTo({ top: area.scrollHeight }));
  await shown(card.getByText(say("approval.moreAbove"), { exact: true }));
  assert.ok((await belowIn(box)) <= 1);
  await press(card, say("approval.refuse"));
}

/** The labels of an Arabic question start where the page does, also in an English page. */
async function answerArabic(page: Page, say: Say, shot: Shot, language: Look["language"]) {
  const card = await asking(page, say("approval.questions"));
  const starts = await card
    .getByRole("heading", { name: "اللغة" })
    .evaluate((label) => getComputedStyle(label).textAlign);
  assert.equal(starts, language === "ar" ? "right" : "left");
  await shot("arabic-question");
  await press(card, say("approval.noAnswer"));
}

const LOOKS: readonly Look[] = [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
];
for (const look of LOOKS) {
  void test(
    `in ${look.language}, a box says where its rest is, and a card names a site and a program at work`,
    LIMIT,
    async () => {
      const asks = [SCROLLS, SITE, TYPES, SECRET, ARABIC];
      const { page, say, userData, close } = await askedApp(`cards-${look.language}`, asks, look);
      const shot = shotsOf(page, look);
      try {
        await answerScrolls(page, say, shot);
        const site = await asking(page, say("approval.site"));
        await shown(site.getByText("https://books.example.com", { exact: true }));
        await shot("site");
        await press(site, say("approval.allow"));
        const types = await asking(page, say("approval.typing"));
        await shown(types.getByText("python3 sort.py --ask", { exact: true }));
        await shot("types");
        await press(types, say("approval.allow"));
        await answerArabic(page, say, shot, look.language);
        await fitCard(page, say);
        // The secret question never had a card, so only the plain one was there to leave.
        assert.deepEqual(heard(userData, ARABIC.method), [{ answers: {} }, { answers: {} }]);
        assertNoErrorsLogged(userData);
      } finally {
        await close();
      }
    },
  );
}

const yesOf = (card: Locator, say: Say) =>
  card.getByRole("button", { name: say("approval.allow"), exact: true });

/** Stops the page's clock, which then moves only as the test drives it. */
async function stopClock(page: Page) {
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 1000);
}

/** Fails unless `yes` is off for all of a card's first second. It comes on with the next one. */
async function assertOffAtFirst(page: Page, yes: Locator) {
  assert.equal(await yes.isDisabled(), true, "a yes was there before anyone could read");
  await page.clock.runFor(999);
  assert.equal(await yes.isDisabled(), true, "a yes came too soon");
  await page.clock.runFor(1000);
}

void test("a new card takes no yes in its first second, and a no at once", LIMIT, async () => {
  const asks = [COMMAND, FILES, QUESTIONS];
  const { page, say, userData, close } = await askedApp("cards-early", asks);
  try {
    const command = await asking(page, say("approval.command"));
    await stopClock(page);
    await press(command, say("approval.refuse"));
    const files = await asking(page, say("approval.files"));
    await assertOffAtFirst(page, yesOf(files, say));
    await press(files, say("approval.allow"));

    const questions = await asking(page, say("approval.questions"));
    const sends = questions.getByRole("button", { name: say("question.send") });
    await questions.getByRole("button", { name: /Warm/ }).click();
    const last = questions.getByRole("textbox").last();
    await last.fill("made-up");
    await last.press("Enter");
    await assertOffAtFirst(page, sends);
    await last.fill("");
    assert.equal(await sends.isDisabled(), true, "a question went without its answer");
    await last.fill("made-up");
    await sends.click();
    await page.clock.resume();
    await fitCard(page, say);
    assert.deepEqual(heard(userData, COMMAND.method), [{ decision: "decline" }]);
    assert.deepEqual(heard(userData, FILES.method), [{ decision: "accept" }]);
    assert.equal(heard(userData, QUESTIONS.method).length, 1);
  } finally {
    await close();
  }
});

for (const look of LOOKS) {
  void test(
    `in ${look.language}, a yes is off again when another card goes and moves its buttons`,
    LIMIT,
    async () => {
      const asks = [COMMAND, { ...FILES, atOnce: true }] as const;
      const app = await askedApp(`cards-two-${look.language}`, asks, look);
      const { page, say, userData, close } = app;
      const [command, files] = [cardOf(page).first(), cardOf(page).last()];
      try {
        await shown(files.getByRole("heading", { name: say("approval.files") }), {
          timeout: STEP_MS,
        });
        assert.equal(await cardOf(page).count(), 2);
        await shotsOf(page, look)("two");
        const yes = yesOf(files, say);
        await yes.click({ trial: true });
        await stopClock(page);
        await press(command, say("approval.refuse"));
        await shown(page.getByText(say("approval.refused"), { exact: true }));
        assert.equal(await cardOf(page).count(), 1);
        await assertOffAtFirst(page, yes);
        await yes.click();
        await page.clock.resume();
        await fitCard(page, say);
        assert.deepEqual(heard(userData, FILES.method), [{ decision: "accept" }]);
      } finally {
        await close();
      }
    },
  );
}

void test(
  "a yes is off again when another card comes and goes within a second",
  LIMIT,
  async () => {
    const when = join(freshFolder("cards-brief-cue"), "second");
    const asks = [COMMAND, { ...FILES, atOnce: true, when }] as const;
    const { page, say, userData, close } = await askedApp("cards-brief", asks);
    try {
      const yes = yesOf(await asking(page, say("approval.command")), say);
      await yes.click({ trial: true });
      await stopClock(page);
      writeFileSync(when, "");
      const files = cardOf(page).filter({ hasText: say("approval.files") });
      await shown(files, { timeout: STEP_MS });
      await press(files, say("approval.refuse"));
      await shown(page.getByText(say("approval.refused"), { exact: true }));
      assert.equal(await cardOf(page).count(), 1);
      await assertOffAtFirst(page, yes);
      await yes.click();
      await page.clock.resume();
      await fitCard(page, say);
      assert.deepEqual(heard(userData, COMMAND.method), [{ decision: "accept" }]);
      assert.deepEqual(heard(userData, FILES.method), [{ decision: "decline" }]);
    } finally {
      await close();
    }
  },
);

const OTHER_LOOKS: readonly Look[] = [
  { language: "en", appearance: "dark" },
  { language: "ar", appearance: "light" },
];
for (const look of OTHER_LOOKS) {
  void test(`the command card in ${look.language}, ${look.appearance}`, LIMIT, async () => {
    const name = `cards-${look.language}-${look.appearance}`;
    const { page, say, close } = await askedApp(name, [COMMAND], look);
    try {
      await asking(page, say("approval.command"));
      await shotsOf(page, look)("command");
    } finally {
      await close();
    }
  });
}

void test("the app never came to the front while the tests ran", neverInFront);
