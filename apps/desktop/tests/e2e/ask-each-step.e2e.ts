// "Ask before each step" in the real app (ARCHITECTURE §4.4): a card shows what the agent wants to
// do in the page, one card holds the steps it sends together, and nothing changes without a yes.
// The agent is scripted. Pictures in dist/e2e/approvals.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  type RunningApp,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import {
  asking,
  cardOf,
  closeForms,
  keptAnswers,
  type Look,
  press,
  shotsOf,
} from "./approval-steps.ts";
import {
  browserBar,
  choose,
  click,
  read,
  tabPage,
  together,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { heard, runsShown, stopNote } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { pickMode, stepPicker } from "./step-mode.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
  await closeForms();
});

const FORM = forms.pageUrl("greenhouse");
// Made-up data only (AGENTS.md, rule 8).
const EMAIL = "rana@example.com";
const WHY = `I have kept a garden plan since 2019.\n${"Your software answers a question I had. ".repeat(4)}`;
const WORKS = "Are you legally authorised to work in the country where you would work? *";
const WHY_NAME = "Why do you want to work at Orchard Lane? *";

/** The app in the mode `stepMode` of Settings, whose fill turn makes `calls` and works on. */
async function appIn(
  name: string,
  { language, appearance }: Look,
  calls: readonly object[],
  stepMode: "ask" | "fill" = "ask",
) {
  const userData = freshFolder(name);
  const turns = turnsIn(language, FORM, [{ calls: [read, ...calls], waits: true }]);
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
  const app = await startApp(userData, { language, appearance, stepMode });
  return { ...app, userData, say: messagesOf(language) };
}

const valueOf = (app: RunningApp, field: string) =>
  tabPage(app, FORM).locator(`#${field}`).inputValue();
const submitted = () => forms.requests.filter((request) => request.submit);
const answers = (userData: string) =>
  heard(userData, "ac_browser_act").map((reply) => JSON.stringify(reply));

/** Waits until the agent heard of `count` of its acts. */
async function untilHeard(app: RunningApp & { readonly userData: string }, count: number) {
  const deadline = Date.now() + STEP_MS;
  const look = async (): Promise<readonly string[]> => {
    const told = answers(app.userData);
    if (told.length >= count) return told;
    if (Date.now() > deadline) throw new Error(`The agent did not hear of ${count} acts in time`);
    // Asks the page, so the look gives way to the app meanwhile.
    await runsShown(app.page);
    return look();
  };
  return look();
}

const noCard = (page: Page) => shown(cardOf(page), { state: "hidden", timeout: STEP_MS });

for (const look of [
  { language: "en", appearance: "light" },
  { language: "ar", appearance: "dark" },
] as const)
  void test(
    `in ${look.language}, each step waits for a yes, and Submit gets no card`,
    LIMIT,
    async () => {
      const why = type(WHY_NAME, WHY);
      const app = await appIn(`ask-steps-${look.language}`, look, [
        together(type("First name *", "Rana"), type("Email *", EMAIL)),
        why,
        why,
        choose(WORKS, "Yes"),
        click("Submit application"),
      ]);
      const { page, say } = app;
      try {
        await toFill(page, say, FORM, "approval");
        const shot = shotsOf(page, look);
        const both = await asking(page, say("approval.steps"));
        await shown(both.getByText(EMAIL, { exact: true }));
        assert.equal(await both.getByRole("listitem").count(), 2);
        await shown(page.locator("[data-next]").getByText(say("waiting.approval")).first());
        await shot("steps-together");
        assert.deepEqual([await valueOf(app, "first_name"), await valueOf(app, "email")], ["", ""]);
        await press(both, say("approval.allowSteps"));

        const long = cardOf(page).filter({ hasText: "2019" });
        await shown(long, { timeout: STEP_MS });
        assert.deepEqual(
          [await valueOf(app, "first_name"), await valueOf(app, "email")],
          ["Rana", EMAIL],
        );
        await shot("steps-long");
        await press(long, say("approval.refuse"));

        // The same step sent again after a no is refused with no card, so the next one is the choice.
        const choice = cardOf(page).filter({ hasText: WORKS.slice(0, 40) });
        await shown(choice, { timeout: STEP_MS });
        assert.equal(await valueOf(app, "question_why"), "");
        await shot("steps-choice");
        await press(choice, say("approval.allowSteps"));

        // The guard gives Submit to the person, with no card and no request to the site.
        const told = await untilHeard(app, 6);
        await shown(browserBar(page).getByText(say("browser.personDriving")), { timeout: STEP_MS });
        assert.match(String(told.at(-1)), /This is for the person/);
        assert.match(String(told[2]), /did not allow this step/);
        assert.match(String(told[3]), /did not allow this step/);
        assert.equal(await cardOf(page).count(), 0);
        assert.deepEqual(await keptAnswers(page), ["allowed", "refused", "allowed"]);
        assert.deepEqual(submitted(), []);
        // Neither the value of a step nor its field is kept with the request.
        const requests = (await runsShown(page))
          .flatMap((run) => run.events)
          .filter((event) => event.kind === "approval");
        assert.deepEqual(
          requests.map((event) => Object.keys(event).toSorted()),
          requests.map(() => ["asks", "at", "kind", "number"]),
        );
      } finally {
        await app.close();
      }
    },
  );

const ENGLISH: Look = { language: "en", appearance: "light" };

void test("a page that changes under the card keeps a yes from acting on it", LIMIT, async () => {
  const app = await appIn("ask-steps-changed", ENGLISH, [type("Email *", EMAIL)]);
  const { page, say } = app;
  try {
    await toFill(page, say, FORM, "approval");
    const card = await asking(page, say("approval.steps"));
    // Another field stands where Email stood, as when a page draws its form again.
    await tabPage(app, FORM).evaluate(() => {
      const label = document.querySelector('label[for="email"]');
      if (label?.firstChild) label.firstChild.textContent = "Email of your referee ";
    });
    await press(card, say("approval.allowSteps"));
    await shown(page.getByText(say("approval.pageChanged")), { timeout: STEP_MS });
    assert.match(String(await untilHeard(app, 1)), /changed/);
    assert.equal(await valueOf(app, "email"), "");
    assert.deepEqual(await keptAnswers(page), ["overtaken"]);
  } finally {
    await app.close();
  }
});

void test(
  "a mode picked while a card waits leaves that card, and holds from the agent's next step",
  LIMIT,
  async () => {
    const steps = [type("First name *", "Rana"), type("Last name *", "Example")];
    const app = await appIn("ask-steps-mode", ENGLISH, [...steps, type("Email *", EMAIL)]);
    const { page, say } = app;
    try {
      await toFill(page, say, FORM, "approval");
      const card = await asking(page, say("approval.steps"));
      await pickMode(page, say, "fill");
      await shown(card);
      assert.equal(await valueOf(app, "first_name"), "");
      await press(card, say("approval.allowSteps"));
      await untilHeard(app, 3);
      await noCard(page);
      assert.equal(await valueOf(app, "email"), EMAIL);
      assert.deepEqual(await keptAnswers(page), ["allowed"]);
    } finally {
      await app.close();
    }
  },
);

void test("Stop, and the person's hand on the tab, each end a card as a no", LIMIT, async () => {
  const app = await appIn("ask-steps-stop", ENGLISH, [type("Email *", EMAIL)]);
  const { page, say } = app;
  try {
    await toFill(page, say, FORM, "approval");
    await asking(page, say("approval.steps"));
    await browserBar(page)
      .getByRole("button", { name: say("browser.takeControl") })
      .click();
    await untilEnded(page, "ended: tookControl");
    await noCard(page);
    assert.equal(await valueOf(app, "email"), "");
    await browserBar(page)
      .getByRole("button", { name: say("browser.handBack") })
      .click();
    await asking(page, say("approval.steps"));
    await page.getByRole("button", { name: say("composer.stop") }).click();
    await shown(stopNote(page, say), { timeout: STEP_MS });
    await noCard(page);
    assert.equal(await valueOf(app, "email"), "");
    assert.deepEqual(await keptAnswers(page), ["unanswered", "unanswered"]);
  } finally {
    await app.close();
  }
});

void test("the default mode asks about no step", LIMIT, async () => {
  const app = await appIn("ask-steps-default", ENGLISH, [type("Email *", EMAIL)], "fill");
  const { page, say } = app;
  try {
    await toFill(page, say, FORM);
    assert.equal(await valueOf(app, "email"), EMAIL);
    assert.deepEqual(await keptAnswers(page), []);
    const mode = say("stepMode.label", { mode: say("stepMode.fill") });
    assert.equal(await stepPicker(page).getAttribute("aria-label"), mode);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
