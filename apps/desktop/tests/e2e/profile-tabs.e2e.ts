// What a change of browser profile does with the tabs that are open (ARCHITECTURE §4.1): it opens
// the page on show again and closes the others, waits for a form on its way, and leaves the page of
// a new application alone when only the default changes.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts profile-tabs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import { isolated } from "../../src/renderer/format.ts";
import { startFormServer } from "../forms/server.ts";
import {
  LIMIT,
  type RunningApp,
  setPageSize,
  shown,
  shownWhen,
  STEP_MS,
  watchFront,
} from "./app.ts";
import {
  browserBar,
  read,
  tabPage,
  tabsAt,
  toFill,
  turnsIn,
  type,
  untilEnded,
} from "./fill-steps.ts";
import { appWith, attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";
import {
  addsProfile,
  changes,
  mark,
  newWorkspace,
  opens,
  picks,
  profileOf,
  rowOf,
  siteTab,
  untilSending,
  untilTabs,
} from "./profile-steps.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const shots = join(import.meta.dirname, "../../dist/pictures/browser-profiles");
mkdirSync(shots, { recursive: true });

const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const POPUPS = forms.pageUrl("popups");
const SENDS = forms.pageUrl("person-sends");
const BESIDE = `${SENDS}#loads`;
const WORK = "Quince work";
const LONG = "Quince work and the Orchard Lane board";
const SIGNED_IN = "session=made-up-session";
const FIRST_TURN = { calls: firstTurnCalls(FORM) };
const HANGS = { calls: [read, type("First name *", "Rana")], waits: true };
const SEARCH = { calls: [], finds: [[LINK, FORM]], says: LINK };

const cookies = (page: Page) => page.evaluate(() => document.cookie);
const signsIn = (page: Page) =>
  page.evaluate((session) => {
    document.cookie = `${session}; max-age=3600`;
  }, SIGNED_IN);

/** Makes the profile called `name` the one new applications open in, as Settings' row offers it. */
async function makesDefault(page: Page, say: Say, name: string) {
  const row = rowOf(page, name);
  await row.getByRole("button", { name: say("settings.profiles.makeDefault") }).click();
  const said = say("settings.profiles.nowDefault", { name: isolated(name) });
  await shown(page.getByRole("status").getByText(said));
  // The button pressed is gone, and the focus stays in its row.
  const rename = row.getByRole("button", { name: say("settings.profiles.rename"), exact: true });
  assert.equal(await rename.evaluate((button) => button === document.activeElement), true);
}

void test("a new default leaves the page open on New application where it is", LIMIT, async () => {
  const app = await appWith("profile-default", "en", [FIRST_TURN]);
  const { page } = app;
  const say = messagesOf("en");
  const form = `${SENDS}#loads`;
  try {
    await newWorkspace(page);
    await opens(page, say, form);
    await untilTabs(page, [form]);
    const typed = (await siteTab(app, form)).getByRole("textbox", { name: "Full name" });
    await typed.fill("Rana Example");
    await addsProfile(page, say, WORK);
    await makesDefault(page, say, WORK);
    await newWorkspace(page);
    await shown(mark(page, say("settings.profiles.first")), { timeout: STEP_MS });
    await untilTabs(page, [form]);
    assert.equal(await typed.inputValue(), "Rana Example", "what the person typed is still there");
    assert.equal(await profileOf(page, null), "1", "the application of that page stays in it");
    await page.evaluate((name) => window.applycalm.renameBrowserProfile({ id: "1", name }), LONG);
    await page.reload();
    await shown(mark(page, LONG), { timeout: STEP_MS });
    await fits(page, "long-en-light");
  } finally {
    await app.close();
  }
});

void test(
  "the page on show opens again in the other profile, and the others close",
  LIMIT,
  async () => {
    const app = await appWith("profile-tabs", "en", [FIRST_TURN]);
    const { page } = app;
    const say = messagesOf("en");
    try {
      await addsProfile(page, say, WORK);
      await newWorkspace(page);
      await opens(page, say, POPUPS);
      await untilTabs(page, [POPUPS]);
      await (
        await siteTab(app, POPUPS)
      )
        .getByRole("link", { name: "The job in a new tab" })
        .click();
      await untilTabs(page, [POPUPS, FORM]);
      await signsIn(await siteTab(app, FORM));
      await picks(page, say, WORK);
      await shown(page.getByRole("alertdialog"));
      await attachmentShot(page, join(shots, "others-en-light.png"));
      await changes(page, say, ["profileReloads", "profileOthers"]);
      await untilTabs(page, [FORM]);
      await shown(mark(page, WORK));
      assert.equal(await cookies(await siteTab(app, FORM)), "", "the page is in the other profile");
      assert.equal(tabsAt(page, POPUPS), 0, "no page stays in the first");
      assert.equal(tabsAt(page, FORM), 1);
    } finally {
      await app.close();
    }
  },
);

void test("a form on its way to its site keeps the profile until it ends", LIMIT, async () => {
  const app = await appWith("profile-sending", "en", [FIRST_TURN]);
  const { page } = app;
  const say = messagesOf("en");
  // The site leaves its first form with no answer.
  const form = `${SENDS}#loads=/sent/second`;
  const why = browserBar(page).getByRole("alert").getByText(say("browser.profileSending"));
  try {
    await addsProfile(page, say, WORK);
    await newWorkspace(page);
    await opens(page, say, form);
    await untilTabs(page, [form]);
    const site = await siteTab(app, form);
    await site.getByRole("textbox", { name: "Full name" }).fill("Rana Example");
    await site.getByRole("button", { name: "Submit application" }).click({ noWaitAfter: true });
    await untilSending(page);
    await picks(page, say, WORK);
    await shown(why);
    assert.equal(await page.getByRole("alertdialog").count(), 0, "it is refused, not asked");
    await attachmentShot(page, join(shots, "sending-en-light.png"));
    assert.equal(await profileOf(page, null), "1");
    // Leaving the page ends the request, so the person is held no longer than that.
    await opens(page, say, LINK);
    await untilTabs(page, [LINK]);
    await picks(page, say, WORK);
    await changes(page, say);
    await shown(mark(page, WORK), { timeout: STEP_MS });
    await shown(why, { state: "detached" });
  } finally {
    await app.close();
  }
});

/** How often the site was asked for the results of the form that carries its fields in its address. */
const found = () => forms.requests.filter(({ path }) => path === "/sent/results").length;
const RESULTS = `${new URL(SENDS).origin}/sent/results?title=Rana`;

/**
 * Opens the page at `form` in the tab, and sends its form with a made-up name. Each form has an
 * address of its own before the "#", as the page reads its kind only as it loads.
 */
async function finds(app: RunningApp, say: Say, form: string) {
  await opens(app.page, say, form);
  await untilTabs(app.page, [form]);
  const site = await siteTab(app, form);
  await site.getByRole("textbox", { name: "Full name" }).fill("Rana");
  await site.getByRole("button", { name: "Find my application" }).click({ noWaitAfter: true });
}

void test("the page a form led to is not asked for again in the other profile", LIMIT, async () => {
  const app = await appWith("profile-answer", "en", [FIRST_TURN]);
  const { page } = app;
  const say = messagesOf("en");
  const MAIN = say("settings.profiles.first");
  try {
    await addsProfile(page, say, WORK);
    await newWorkspace(page);
    for (const [form, profile] of [
      [`${SENDS}?plain#finds`, WORK],
      [`${SENDS}?shadow#finds=shadow`, MAIN],
    ] as const) {
      const before = found();
      await finds(app, say, form);
      await untilTabs(page, [RESULTS]);
      await picks(page, say, profile);
      await shown(page.getByRole("alertdialog"));
      await attachmentShot(page, join(shots, "answer-en-light.png"));
      await changes(page, say, ["profileAnswer", "profileBefore"]);
      await untilTabs(page, [form]);
      await shown(mark(page, profile));
      assert.equal(found() - before, 1, "the site had the form once");
    }
    // The tab the form opened for its answer showed no page before, so nothing opens for it.
    const before = found();
    const tab = `${SENDS}?tab#finds=tab`;
    await finds(app, say, tab);
    await untilTabs(page, [tab, RESULTS]);
    await picks(page, say, WORK);
    await changes(page, say, ["profileAnswer", "profileOthers"]);
    await shown(mark(page, WORK));
    await shown(page.getByText(say("browser.noPage"), { exact: true }));
    assert.equal(found() - before, 1);
    // It is on its way until its site answers, as any other form is.
    await finds(app, say, `${SENDS}?silent#finds=/silent`);
    await untilSending(page);
  } finally {
    await app.close();
  }
});

void test(
  "a window goes with the tabs it stands in, unless the person typed there",
  LIMIT,
  async () => {
    const app = await appWith("profile-beside", "en", [FIRST_TURN, FIRST_TURN, FIRST_TURN]);
    const { page } = app;
    const say = messagesOf("en");
    /** Begins an application, whose turn ends at its site card. */
    const begins = async () => {
      await newWorkspace(page);
      await send(page, say, LINK);
      await siteCard(page, say, FORM);
      await untilEnded(page, "ended");
      await untilTabs(page, [LINK]);
      return shownId(page);
    };
    const opensBeside = async (address: string) => {
      await (await siteTab(app, LINK)).evaluate((to) => void window.open(to), address);
      await untilTabs(page, [LINK, address]);
    };
    try {
      await addsProfile(page, say, WORK);
      await begins();
      await opensBeside(POPUPS);
      // The next application takes the same tabs, as nothing there waits, and the window closes.
      const typedFor = await begins();
      assert.equal(tabsAt(page, POPUPS), 0);
      await opensBeside(BESIDE);
      const name = tabPage(app, BESIDE).getByRole("textbox", { name: "Full name" });
      await name.click();
      await name.pressSequentially("Rana Haddad");
      // What was typed keeps these tabs, so the next one gets others.
      const last = await begins();
      await page.goto(`applycalm://app/index.html#workspace/${typedFor}`);
      await untilTabs(page, [LINK, BESIDE]);
      assert.equal(await name.inputValue(), "Rana Haddad");
      await picks(page, say, WORK);
      await shown(page.getByRole("alertdialog"));
      await attachmentShot(page, join(shots, "beside-en-light.png"));
      await changes(page, say, ["profileReloads", "profileOthers"]);
      await shown(mark(page, WORK));
      await untilTabs(page, [BESIDE]);
      assert.notEqual(await profileOf(page, typedFor), "1");
      assert.equal(await profileOf(page, last), "1", "the others stay in theirs");
      assert.equal(tabsAt(page, LINK), 1);
    } finally {
      await app.close();
    }
  },
);

/** Opens the search result of an application that waits, and moves the two to the other profile. */
async function movesResult(app: RunningApp, say: Say) {
  const { page } = app;
  await addsProfile(page, say, WORK);
  await newWorkspace(page);
  await send(page, say, "Orchard Lane, garden planner");
  await siteCard(page, say, FORM);
  const application = shownId(page);
  const ask = { application, link: LINK };
  assert.ok(await page.evaluate((asked) => window.applycalm.openSearchLink(asked), ask));
  await untilTabs(page, [LINK, LINK]);
  await signsIn(tabPage(app, LINK));
  await picks(page, say, WORK);
  await changes(page, say, ["profileReloads", "profileOthers"]);
  await untilTabs(page, ["", LINK]);
  await shown(mark(page, WORK));
  // One tab alone shows it, so none of the application stays in the first profile.
  assert.equal(await cookies(await siteTab(app, LINK)), "");
  return application;
}

void test(
  "a search result moves with its application, and a job saved there stays there",
  LIMIT,
  async () => {
    const app = await appWith("profile-result", "en", [SEARCH, FIRST_TURN]);
    const { page } = app;
    const say = messagesOf("en");
    try {
      const application = await movesResult(app, say);
      const work = await profileOf(page, application);
      assert.notEqual(work, "1");
      await page.getByRole("button", { name: say("browser.saveJob") }).click();
      await shownWhen(
        page,
        ({ was }) => /workspace\/\d+/.test(location.hash) && !location.hash.endsWith(`/${was}`),
        { was: application },
        { timeout: STEP_MS },
      );
      assert.equal(
        await profileOf(page, shownId(page)),
        work,
        "its sign-ins are those it was read with",
      );
      assert.equal(await profileOf(page, null), "1");
    } finally {
      await app.close();
    }
  },
);

/** Where the toolbar, its parts and the profile's icon stand, and the room of the address. */
const toolbarOf = (page: Page) =>
  browserBar(page).evaluate((pane) => {
    const named = pane.querySelector("[data-part=browser-profile]");
    const bar = named?.parentElement;
    const icon = named?.querySelector("svg");
    const field = bar?.querySelector("input");
    if (!named || !bar || !icon || !field) throw new Error("The toolbar misses a part");
    const [whole, name, drawn, ...parts] = [bar, named, icon, ...bar.children].map((part) => {
      const { left, right } = part.getBoundingClientRect();
      return { left, right };
    });
    if (!whole || !name || !drawn) throw new Error("The toolbar misses a part");
    // A field only a form reads is 1 px wide, and stands out of the bar.
    const seen = parts.filter(({ left, right }) => right - left > 1);
    return { whole, name, drawn, parts: seen, address: field.clientWidth };
  });

interface Span {
  readonly left: number;
  readonly right: number;
}
const inside = (part: Span, whole: Span) => part.left >= whole.left && part.right <= whole.right;

/** Checks the toolbar beside the name on show at both sizes, and takes its pictures. */
async function fits(page: Page, shot: string) {
  const sizes = [
    [1280, 800],
    [960, 640],
  ] as const;
  for (const [width, height] of sizes) {
    await setPageSize(page, { width, height });
    const bar = await toolbarOf(page);
    await attachmentShot(page, join(shots, `${shot}-${width}.png`));
    const said = `${shot} at ${width}: ${JSON.stringify(bar)}`;
    const parts = bar.parts.every((part) => inside(part, bar.whole));
    assert.ok(parts, `More and every part before it stand in the bar, ${said}`);
    const icon = bar.drawn.right - bar.drawn.left === 16 && inside(bar.drawn, bar.name);
    assert.ok(icon, `the icon stands whole, ${said}`);
    assert.ok(bar.address >= 60, `the address keeps some room, ${said}`);
  }
}

for (const [language, look, other, names] of [
  ["en", "light", "Private", [WORK, LONG]],
  ["ar", "dark", "شخصي", ["عمل السفرجل", "عمل السفرجل ومواقع وظائف بستان"]],
] as const) {
  void test(
    `the toolbar holds every button while the agent works (${language})`,
    LIMIT,
    async () => {
      const app = await appWith(
        `profile-width-${language}`,
        language,
        turnsIn(language, FORM, [HANGS]),
        look,
      );
      const { page } = app;
      const say = messagesOf(language);
      const take = browserBar(page).getByRole("button", { name: say("browser.takeControl") });
      try {
        await addsProfile(page, say, other);
        await newWorkspace(page);
        await toFill(page, say, FORM);
        await shown(take, { timeout: STEP_MS });
        await fits(page, `agent-main-${language}-${look}`);
        for (const [at, name] of names.entries()) {
          await page.evaluate(
            (to) => window.applycalm.renameBrowserProfile({ id: "1", name: to }),
            name,
          );
          await page.reload();
          await shown(mark(page, name), { timeout: STEP_MS, state: "attached" });
          await shown(take, { timeout: STEP_MS });
          await fits(page, `agent-${at === 0 ? "name" : "long"}-${language}-${look}`);
        }
      } finally {
        await app.close();
      }
    },
  );
}

void test("the app never came to the front while the tests ran", neverInFront);
