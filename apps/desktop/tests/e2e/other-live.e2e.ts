// The live page of an application of another computer, from this one (ARCHITECTURE §8), with two
// real apps: the person looks at the site before they confirm it, takes the page, fills its form
// with this computer's mouse and keys, and presses its own Submit. The AI is the scripted stand-in.
// Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts other-live
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { LIMIT, type RunningApp, shown, STEP_MS, watchFront } from "./app.ts";
import { choose, handoff, read, SUMMARY, tabPage, turnsIn } from "./fill-steps.ts";
import { REASONS } from "./fit-steps.ts";
import {
  adds,
  type Both,
  computerWith,
  inside,
  otherOne,
  part,
  starts,
} from "./other-computer-steps.ts";
import {
  answersTwice,
  clicksUntil,
  drawn,
  fillsForm,
  holds,
  holdsEnter,
  keep,
  line,
  opensPage,
  stage,
  takes,
  types,
  waitsUnderSettings,
} from "./other-live-steps.ts";
import { press } from "./phone-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(() => forms.close());
const FORM = forms.pageUrl("phone-apply");
const FRAMED = forms.pageUrl("phone-framed");
const SENDS = forms.pageUrl("choice-posts-here");
const LEAVES = { calls: [read, handoff("unknown_question", "Fill in the form yourself, please.")] };
const submitted = () => forms.requests.filter(({ submit }) => submit).length;

interface Started extends Both {
  readonly close: () => Promise<unknown>;
}

/** Both computers with an application on `form` there, whose page waits for the person. */
async function toPage(
  name: string,
  language: "en" | "ar",
  form: string,
  fills: readonly object[],
): Promise<Started> {
  const [there, here] = await Promise.all([
    computerWith(name, language, turnsIn(language, form, fills)),
    otherOne(name, language),
  ]);
  const both = { page: here.page, home: there.app, say: there.say };
  const { page, say } = both;
  try {
    await adds(page, there.app.page, say, there.folder);
    await page.goto("applycalm://app/index.html#other");
    await (await starts(both, form)).getByRole("link").click();
    await looksFirst(both, name);
    await shown(part(page).getByText(REASONS[0] ?? ""), { timeout: STEP_MS });
    await press(page, say("fit.tailor"));
    await shown(part(page).getByText(SUMMARY), { timeout: STEP_MS });
    await press(page, say("workspace.approveCv"));
  } catch (error) {
    await Promise.all([here.close(), there.app.close()]);
    throw error;
  }
  return { ...both, close: () => Promise.all([here.close(), there.app.close()]) };
}

/** The person looks at the site there before they confirm it, where they look. */
async function looksFirst({ page, say }: Both, name: string): Promise<void> {
  await press(page, say("site.open"));
  await drawn(page);
  await shown(line(page).getByText(say("site.question")), { timeout: STEP_MS });
  await keep(page, `${name}-site`);
  await press(page, say("site.confirm"));
}

/** The tab there, whose own messages are left for the person to answer. */
function leftAlone(home: RunningApp, form: string): Page {
  const tab = tabPage(home, form);
  tab.on("dialog", () => undefined);
  return tab;
}

const untilApplied = ({ page }: RunningApp) =>
  until("the application under Applied", async () => {
    const [job] = await page.evaluate(() => window.applycalm.listApplications());
    return job?.status === "applied" ? true : undefined;
  });

void test(
  "a person fills and sends a form that their other computer has open, in English",
  LIMIT,
  async () => {
    const both = await toPage("other-live-en", "en", FORM, [LEAVES, LEAVES]);
    const { page, home, say } = both;
    try {
      const before = submitted();
      await opensPage(both);
      const tab = leftAlone(home, FORM);
      await drawn(page);
      await shown(line(page).getByText(say("other.page.line.take")));
      await keep(page, "en-watched");
      await takes(both, tab);
      await types(both, tab.locator("#full_name"), "Rana Haddad");
      await keep(page, "en-typing");
      await page.keyboard.press("Backspace");
      await holds(tab.locator("#full_name"), "Rana Hadda");
      // Enter sends the form of this field, and with Shift it is a new line, which the field leaves out.
      await page.keyboard.press("Shift+Enter");
      await page.keyboard.type("d");
      await holds(tab.locator("#full_name"), "Rana Haddad");
      assert.equal(submitted(), before);
      // The agent goes on with the page, and gives it back.
      await press(page, say("browser.handBack"));
      await shown(line(page).getByText(say("other.page.line.take")), { timeout: STEP_MS });
      await takes(both, tab);
      await tab.locator("#full_name").fill("");
      await answersTwice(both, tab);
      await holdsEnter(both, tab);
      await tab.locator("#full_name").fill("");
      await fillsForm(both, tab, { name: "山田 花子", city: "大阪市" });
      await keep(page, "en-filled");
      assert.equal(submitted(), before);
      await clicksUntil(both, tab.locator("#submit"), async () => submitted() > before);
      await untilApplied(home);
      assert.equal(submitted(), before + 1);
      await shown(page.getByText(say("other.applied.now", { computer: inside(say) })), {
        timeout: STEP_MS,
      });
      await keep(page, "en-gone");
    } finally {
      await both.close();
    }
  },
);

/** The wheel and the keys move a page that is longer than its room, and Escape leaves it. */
async function movesAbout({ page, say }: Both, tab: Page): Promise<void> {
  const down = () => tab.evaluate(() => scrollY);
  const body = tab.locator("body");
  await body.evaluate((at) => at.style.setProperty("min-height", "3000px"));
  await stage(page).hover();
  await page.mouse.wheel(0, 300);
  await until("the page to go down", async () => ((await down()) > 0 ? true : undefined));
  await stage(page).focus();
  await page.keyboard.press("PageUp");
  await until("the page to go up", async () => ((await down()) === 0 ? true : undefined));
  await page.keyboard.press("Escape");
  const control = page.getByRole("button", { name: say("browser.handBack"), exact: true });
  assert.equal(await control.evaluate((at) => at === document.activeElement), true);
}

void test(
  "a person fills and sends a form in a frame there, in Arabic, and moves about its page",
  LIMIT,
  async () => {
    const both = await toPage("other-live-ar", "ar", FRAMED, [LEAVES]);
    const { page, home } = both;
    try {
      const before = submitted();
      await opensPage(both);
      const tab = leftAlone(home, FRAMED);
      const frame = tab.frameLocator('iframe[title="Application form"]');
      await takes(both, tab);
      await fillsForm(both, frame, { name: "ليلى منصور", city: "القاهرة" });
      await keep(page, "ar-filled");
      await movesAbout(both, tab);
      await waitsUnderSettings(both, tab);
      assert.equal(submitted(), before);
      await clicksUntil(both, frame.locator("#submit"), async () => submitted() > before);
      await untilApplied(home);
      assert.equal(submitted(), before + 1);
    } finally {
      await both.close();
    }
  },
);

void test(
  "a form the other computer held goes out on the person's Send it here, once",
  LIMIT,
  async () => {
    const leaves = handoff("button_needs_human", "Look at the form, please.");
    const fills = [{ calls: [read, choose("Start date", "March"), leaves] }];
    const both = await toPage("other-live-sends", "en", SENDS, fills);
    const { page, say } = both;
    try {
      const before = submitted();
      await shown(part(page).getByText(say("other.there.heldHere")), { timeout: STEP_MS });
      await keep(page, "held-card");
      await part(page)
        .getByRole("link", { name: say("other.page.open"), exact: true })
        .click();
      await drawn(page);
      await shown(line(page).getByText(say("other.page.line.takeToSend")));
      await press(page, say("browser.takeControl"));
      await shown(line(page).getByText(say("other.page.line.held")), { timeout: STEP_MS });
      await line(page)
        .getByRole("button", { name: say("feed.sendIt"), exact: true })
        .click();
      const asks = page.getByRole("dialog");
      await shown(asks.getByText(say("other.page.heldWhole", { computer: inside(say) })));
      await keep(page, "held-asks");
      assert.equal(submitted(), before);
      await asks.getByRole("button", { name: say("feed.sendIt"), exact: true }).click();
      await until("the form at its site", async () =>
        submitted() === before + 1 ? true : undefined,
      );
      await shown(line(page).getByText(say("other.page.line.formSent")), { timeout: STEP_MS });
      // The button goes in the same moment, as a second press would look possible.
      assert.equal(await line(page).getByRole("button").count(), 0);
      await keep(page, "held-sent");
    } finally {
      await both.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
