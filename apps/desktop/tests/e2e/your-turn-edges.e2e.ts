// Your turn where a person can be led to the wrong application: the page of an address beside the
// list, one that does not open, a notification for another application of the same kind, and what the
// agent asks in a request of its own. The AI is the scripted stand-in and every employer is made up.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts your-turn-edges
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { PROFILE_CHANNELS } from "../../src/shared/profile-calls.ts";
import { startFormServer } from "../forms/server.ts";
import { QUESTIONS as ASKS } from "./approval-asks.ts";
import { askedApp, cardOf, closeForms } from "./approval-steps.ts";
import {
  freshFolder,
  LIMIT,
  type RunningApp,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { appWith } from "./fit-steps.ts";
import { heard, shownId } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import { untilTold } from "./notice-steps.ts";
import {
  addsProfile,
  changes,
  mark,
  opens as types,
  picks,
  profileOf,
  siteTab,
} from "./profile-steps.ts";
import { goTo } from "./sign-steps.ts";
import {
  addressOf,
  HARBOUR,
  type Job,
  jobShown,
  QUARRY,
  QUESTIONS,
  seedAddresses,
  seedForm,
  seedQuestions,
  TALLBIRD,
  turnPage,
} from "./turn-steps.ts";
import { givesAnswer, holdsAnswer } from "./hold-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
  await closeForms();
});

// Made-up data only (AGENTS.md, rule 8).
const LOCAL: Job = { company: "Lever", role: "Support Engineer", form: forms.pageUrl("lever") };
const WORK = "Quince work";
const NAME = "Rana Example";
const TURNS = [{ calls: [], says: "I opened the form." }];
const NARROW = { width: 960, height: 640 };

const openPage = (page: Page, say: Say, id: number) =>
  addressOf(page, id).getByRole("button", { name: say("site.open"), exact: true });
const closePage = (page: Page, say: Say) =>
  page.getByRole("button", { name: say("turn.closePage"), exact: true }).click();
const hasFocus = (page: Page, say: Say, id: number) =>
  openPage(page, say, id).evaluate((button) => button === document.activeElement);

/** Whether `part` is wholly in sight in the list, which is scrolled down to it. */
const inSight = (part: Locator) =>
  part.evaluate((element) => {
    const list = element.closest("[data-part=your-turn]");
    if (list === null) return false;
    const [own, box] = [element.getBoundingClientRect(), list.getBoundingClientRect()];
    return list.scrollTop > 0 && own.top >= box.top && own.bottom <= box.bottom;
  });

/** Opens the page of the address at `id` beside the list. */
async function opens(page: Page, say: Say, id: number) {
  await openPage(page, say, id).click();
  await shownWhen(page, ({ to }) => location.hash === to, {
    to: `#applications/turn/addresses/${id}`,
  });
}

/** The pane beside the list shows and changes the profile of the application whose page it has. */
async function changesOwnProfile(page: Page, say: Say, id: number) {
  const first = say("settings.profiles.first");
  await addsProfile(page, say, WORK);
  const work = await page.evaluate(async (name) => {
    const { settings } = await window.applycalm.getSettings();
    return settings.browserProfiles?.find((one) => one.name === name)?.id ?? "";
  }, WORK);
  // New applications open in that profile too, so the pick below is of this application alone.
  await page.evaluate((profile) => window.applycalm.chooseBrowserProfile(profile), work);
  const given = await page.evaluate((change) => window.applycalm.giveProfile(change), {
    application: String(id),
    profile: work,
  });
  assert.equal(given, "given");
  await goTo(page, "#applications/turn/addresses");
  await opens(page, say, id);
  await shown(mark(page, WORK), { timeout: STEP_MS });
  assert.equal(await page.locator("[data-part=find-here]").count(), 0);
  assert.equal(await page.getByRole("button", { name: say("browser.saveJob") }).count(), 0);
  await picks(page, say, first);
  await changes(page, say);
  await shown(mark(page, first), { timeout: STEP_MS });
  assert.equal(await profileOf(page, String(id)), "1");
  assert.equal(await profileOf(page, null), work, "the next new application keeps its own");
  const kept = await page.evaluate(async () => (await window.applycalm.getSettings()).settings);
  assert.equal(kept.browserProfile, work);
}

/** The X of the page on show asks before a started form goes. Cancel keeps it as it was. */
async function asksBeforeItGoes(app: RunningApp, say: Say) {
  const { page } = app;
  const name = (await siteTab(app, LOCAL.form)).getByLabel("Full name");
  await name.click();
  await name.pressSequentially(NAME);
  const x = page
    .getByRole("list", { name: say("browser.tabs") })
    .getByRole("listitem")
    .filter({ has: page.locator("[aria-current=true]") })
    .getByRole("button", { name: say("browser.closeTab") });
  const asks = page.getByRole("alertdialog", { name: say("browser.closeTitle") });
  await x.click();
  await shown(asks, { timeout: STEP_MS });
  await shown(asks.getByText(say("browser.closeKeeps"), { exact: true }));
  await asks.getByRole("button", { name: say("commands.cancel"), exact: true }).click();
  await shown(asks, { state: "detached" });
  assert.equal(await name.inputValue(), NAME, "the form stays with what was typed");
  await x.click();
  await asks.getByRole("button", { name: say("browser.closeYes"), exact: true }).click();
  // The pane is there for the page alone, so it goes with the last one.
  await shown(page.locator("[data-part=browser]"), { state: "detached", timeout: STEP_MS });
}

/** What the person typed over one address's page and did not send is not there over another's. */
async function forgetsTyped(
  page: Page,
  say: Say,
  { local, lumen }: Record<"local" | "lumen", number>,
) {
  await opens(page, say, local);
  const field = page.locator("[data-part=browser] input[data-part=address]");
  await shown(field, { timeout: STEP_MS });
  await field.fill(NAME);
  await opens(page, say, lumen);
  await shown(addressOf(page, lumen).getByRole("alert"), { timeout: STEP_MS });
  assert.notEqual(await field.inputValue(), NAME);
}

void test(
  "the page beside the list has its own application's profile, and asks before it goes",
  LIMIT,
  async () => {
    const app = await appWith("your-turn-beside", "en", TURNS);
    const { page, userData } = app;
    const say = messagesOf("en");
    try {
      const ids = await seedAddresses(userData, LOCAL);
      await changesOwnProfile(page, say, ids.local);
      await asksBeforeItGoes(app, say);
      assert.ok(await hasFocus(page, say, ids.local), "the keys go back to the address");
      // The first tab is the agent's, and a form begun there goes no more easily.
      await goTo(page, `#applications/turn/addresses/${ids.local}`);
      await types(page, say, LOCAL.form);
      await asksBeforeItGoes(app, say);
      // The address waits as before, and its page can be opened again.
      await openPage(page, say, ids.local).click();
      await siteTab(app, LOCAL.form);
      assert.equal(await addressOf(page, ids.local).getAttribute("aria-current"), "true");
      await forgetsTyped(page, say, ids);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a question about a profile waits for the application it was asked for",
  LIMIT,
  async () => {
    const userData = freshFolder("your-turn-asked");
    const main = join(import.meta.dirname, "limit-main.ts");
    const app = await startApp(userData, { language: "en", appearance: "light" }, { main });
    const { page } = app;
    const say = messagesOf("en");
    const asks = page.getByRole("alertdialog");
    const channel = PROFILE_CHANNELS.change;
    const answer = { pages: 1, opens: "again", others: false };
    try {
      const { local, lumen } = await seedAddresses(userData, LOCAL);
      await addsProfile(page, say, WORK);
      await goTo(page, "#applications/turn/addresses");
      await opens(page, say, local);
      await shown(mark(page, say("settings.profiles.first")), { timeout: STEP_MS });
      await holdsAnswer(page, userData, channel, answer);
      await picks(page, say, WORK);
      await opens(page, say, lumen);
      await shown(addressOf(page, lumen).getByRole("alert"), { timeout: STEP_MS });
      await givesAnswer(page, channel);
      // A later answer of the same main process has reached the page, and so has this one.
      await page.evaluate(() => window.applycalm.getProfileChange(null));
      await page.evaluate(() => new Promise(requestAnimationFrame));
      assert.equal(await asks.count(), 0, "nothing asks over another application's page");
      // The other application asks the same, and its answer leaves the first question as it is.
      await picks(page, say, WORK);
      await shown(asks, { timeout: STEP_MS });
      await asks.getByRole("button", { name: say("commands.cancel"), exact: true }).click();
      await shown(asks, { state: "hidden" });
      await opens(page, say, local);
      await changes(page, say);
      await shown(mark(page, WORK), { timeout: STEP_MS });
      const last = [await profileOf(page, String(local)), await profileOf(page, String(lumen))];
      assert.deepEqual([last[0] === "1", last[1]], [false, "1"]);
    } finally {
      await app.close();
    }
  },
);

void test(
  "why a profile was not changed stays with its application while another one's says the same",
  LIMIT,
  async () => {
    const userData = freshFolder("your-turn-refused");
    const main = join(import.meta.dirname, "limit-main.ts");
    const app = await startApp(userData, { language: "en", appearance: "light" }, { main });
    const { page } = app;
    const say = messagesOf("en");
    const why = page.locator("[data-part=profile-trouble]");
    const channel = PROFILE_CHANNELS.change;
    try {
      const { local, lumen } = await seedAddresses(userData, LOCAL);
      await addsProfile(page, say, WORK);
      await goTo(page, "#applications/turn/addresses");
      await opens(page, say, local);
      await shown(mark(page, say("settings.profiles.first")), { timeout: STEP_MS });
      await holdsAnswer(page, userData, channel, "working");
      await picks(page, say, WORK);
      await opens(page, say, lumen);
      await shown(addressOf(page, lumen).getByRole("alert"), { timeout: STEP_MS });
      await givesAnswer(page, channel);
      await picks(page, say, WORK);
      await shown(why.getByText(say("browser.profileWorking")), { timeout: STEP_MS });
      await why.getByRole("button").click();
      await shown(why, { state: "hidden" });
      await opens(page, say, local);
      await shown(why.getByText(say("browser.profileWorking")), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

void test(
  "an address that does not open says so at its row, and the list keeps its place",
  LIMIT,
  async () => {
    const app = await appWith("your-turn-fails", "en", TURNS);
    const { page, userData } = app;
    const say = messagesOf("en");
    try {
      const { lumen } = await seedAddresses(userData, LOCAL);
      await goTo(page, "#applications/turn");
      await setPageSize(page, NARROW);
      await opens(page, say, lumen);
      const failed = addressOf(page, lumen).getByRole("alert");
      await shown(failed.getByText(say("site.openFailed"), { exact: true }), { timeout: STEP_MS });
      assert.ok(await inSight(failed), "the words are in sight");
      assert.ok(await inSight(openPage(page, say, lumen)), "and so is the button");
      assert.ok(await hasFocus(page, say, lumen), "the keys stay on the button that was pressed");
      await closePage(page, say);
      await shown(page.locator("[data-part=browser]"), { state: "detached" });
      assert.ok(await inSight(addressOf(page, lumen)), "the list did not jump to its top");
      assert.ok(await hasFocus(page, say, lumen), "the keys go back to the address");
      assert.equal(await failed.count(), 1);
    } finally {
      await app.close();
    }
  },
);

void test(
  "each notification leads to its own application, wherever the page went since",
  LIMIT,
  async () => {
    const app = await appWith("your-turn-notices", "en", TURNS);
    const { page, userData } = app;
    const say = messagesOf("en");
    const asks = ({ company }: Job) =>
      shown(jobShown(page).getByText(QUESTIONS[company] ?? ""), { timeout: STEP_MS });
    const presses = (id: number) => writeFileSync(join(userData, "notice-press"), String(id));
    const steps = (to: string) =>
      turnPage(page)
        .getByRole("button", { name: say(to), exact: true })
        .click();
    try {
      const { harbour, quarry, tallbird } = await seedQuestions(userData);
      let count = 0;
      // The app hears of what another connection wrote once something of the application changes.
      // Each is told of once the person pressed the one before, so no two share a notification.
      const isTold = async (id: number, { role }: Job) => {
        await page.evaluate((input) => window.applycalm.renameApplication(input), {
          application: String(id),
          name: role,
        });
        count += 1;
        await untilTold(userData, count);
      };
      await goTo(page, `#applications/turn/questions/${harbour}`);
      await asks(HARBOUR);
      await isTold(quarry, QUARRY);
      presses(quarry);
      await asks(QUARRY);
      await goTo(page, `#applications/turn/questions/${harbour}`);
      await asks(HARBOUR);
      await steps("turn.next");
      await asks(QUARRY);
      // The bar has this address already, so nothing moves there.
      await isTold(harbour, HARBOUR);
      presses(harbour);
      await asks(HARBOUR);
      await steps("turn.next");
      await asks(QUARRY);
      await isTold(tallbird, TALLBIRD);
      // An address leads to its row, and opens nothing of the site.
      presses(tallbird);
      await shownWhen(
        page,
        ({ id }) => document.activeElement?.getAttribute("data-application") === id,
        { id: String(tallbird) },
      );
      await shown(addressOf(page, tallbird));
      assert.equal(await page.locator("[data-part=browser]").count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("a form whose site was taken back asks for that site on the page", LIMIT, async () => {
  const app = await appWith("your-turn-taken", "en", TURNS);
  const { page, userData } = app;
  const say = messagesOf("en");
  try {
    const id = await seedForm(userData);
    await page.evaluate(async () => {
      const sites = await window.applycalm.listConfirmedSites();
      for (const site of sites) await window.applycalm.revokeConfirmedSite(site.id);
    });
    await goTo(page, "#applications/turn/addresses");
    const again = jobShown(page).getByRole("button", { name: say("ready.confirmSite") });
    await shown(again, { timeout: STEP_MS });
    assert.equal(await turnPage(page).getByText(say("turn.unread")).count(), 0);
    await again.click();
    const row = addressOf(page, id);
    await shown(row.getByText(say("turn.doubts.takenBack"), { exact: true }), { timeout: STEP_MS });
  } finally {
    await app.close();
  }
});

void test(
  "a form whose page is gone leads to its application, which has its buttons",
  LIMIT,
  async () => {
    const app = await appWith("your-turn-gone", "en", TURNS);
    const { page, userData } = app;
    const say = messagesOf("en");
    try {
      const id = await seedForm(userData);
      await goTo(page, "#applications/turn/rest");
      const row = turnPage(page).locator(`li[data-application="${id}"]`);
      await row.getByRole("link", { name: say("turn.openApplication") }).click();
      await shownWhen(page, ({ to }) => location.hash === to, { to: `#workspace/${id}` });
      const open = page.getByRole("button", { name: say("ready.openPage"), exact: true });
      await shown(open.first(), { timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

void test(
  "what the agent asks in a request of its own is answered on the page",
  LIMIT,
  async () => {
    const app = await askedApp("your-turn-asks", [ASKS]);
    const { page, say, userData } = app;
    try {
      await shown(cardOf(page), { timeout: STEP_MS });
      const id = shownId(page);
      await goTo(page, `#applications/turn/questions/${id}`);
      const card = jobShown(page).locator("[data-part=approval]");
      await shown(card, { timeout: STEP_MS });
      await card.getByRole("button", { name: /Warm/ }).click();
      await card.getByRole("textbox").last().fill("made-up");
      // They go to another place and come back, and the answers are as they left them.
      await goTo(page, "#profile");
      await goTo(page, `#applications/turn/questions/${id}`);
      await shown(card, { timeout: STEP_MS });
      assert.equal(await card.getByRole("textbox").last().inputValue(), "made-up");
      await card.getByRole("button", { name: say("question.send"), exact: true }).click();
      await shown(card, { state: "detached", timeout: STEP_MS });
      assert.deepEqual(heard(userData, ASKS.method), [
        { answers: { tone: { answers: ["Warm"] }, constructor: { answers: ["made-up"] } } },
      ]);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
