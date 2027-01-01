// Popups and new windows of the person's tab (ARCHITECTURE §4.5), through the real app: a page's
// popup, a link to a new tab and a form the person posts to a new window each open in a tab of
// their own on the same profile, and a form posted to a new window during an agent's turn opens
// nothing.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import type { PageName } from "../forms/page-names.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  type RunningApp,
  shown,
  STEP_MS,
  startApp,
  watchFront,
  shownAt,
} from "./app.ts";
import { endings, send } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const SETTINGS = { language: "en", appearance: "light" } as const;
const say = messagesOf("en");

/** Types `address` in the tab's field, and waits until a page with `title` has opened. */
async function open(app: RunningApp, address: string, title: string): Promise<void> {
  const field = app.page.getByRole("textbox", { name: say("browser.address") });
  await field.fill(address);
  await field.press("Enter");
  await shown(app.page.getByRole("button", { name: title }), { timeout: STEP_MS });
}

/** The tab's own page, as the DevTools connection sees it. */
function tabPage(app: RunningApp, page: PageName): Page {
  const pages = app.page
    .context()
    .browser()
    ?.contexts()
    .flatMap((context) => context.pages());
  const tab = pages?.find((candidate) => candidate.url() === forms.pageUrl(page));
  if (tab === undefined) throw new Error(`No page of the app shows ${page}`);
  return tab;
}

/** Every address the app's pages show, the app's own window's among them. */
const addresses = (app: RunningApp): string[] =>
  app.page
    .context()
    .browser()
    ?.contexts()
    .flatMap((context) => context.pages().map((page) => page.url())) ?? [];

/** How many forms reached the server, from every test of this file. */
const submits = () => forms.requests.filter((request) => request.submit).length;

/** The page `opener` opens as `act` runs, once its document has loaded. */
async function popupOf(opener: Page, act: () => Promise<unknown>): Promise<Page> {
  const [opened] = await Promise.all([opener.waitForEvent("popup", { timeout: STEP_MS }), act()]);
  await opened.waitForLoadState("domcontentloaded", { timeout: STEP_MS });
  return opened;
}

/** Waits until `page` has closed as `act` runs. */
const closesBy = (page: Page, act: () => Promise<unknown>) =>
  Promise.all([page.waitForEvent("close", { timeout: STEP_MS }), act()]);

/** The tab strip's names, in order, and the name of the tab on show. */
async function stripOf(app: RunningApp): Promise<{ names: string[]; shown: string }> {
  const strip = app.page.getByRole("list", { name: say("browser.tabs") });
  const tabs = await strip.getByRole("listitem").evaluateAll((items) =>
    items.map((item) => {
      const tab = item.querySelector("button");
      return { name: tab?.textContent ?? "", shown: tab?.getAttribute("aria-current") === "true" };
    }),
  );
  return {
    names: tabs.map((tab) => tab.name),
    shown: tabs.find((tab) => tab.shown)?.name ?? "",
  };
}

/** Waits until the tab strip names `names`, in order, with `current` on show. */
async function untilStrip(app: RunningApp, names: readonly string[], current: string) {
  const deadline = Date.now() + STEP_MS;
  const wanted = JSON.stringify({ names, shown: current });
  const seen = async (): Promise<void> => {
    const strip = JSON.stringify(await stripOf(app));
    if (strip === wanted) return;
    if (Date.now() > deadline) throw new Error(`The strip showed ${strip}, not ${wanted}`);
    await seen();
  };
  await seen();
  // The strip is reviewed as any other state a test waits for.
  await shown(app.page.getByRole("list", { name: say("browser.tabs") }));
}

/** The close button of the tab at `index` of the strip. */
const closeOf = (app: RunningApp, index: number) =>
  app.page
    .getByRole("list", { name: say("browser.tabs") })
    .getByRole("listitem")
    .nth(index)
    .getByRole("button", { name: say("browser.closeTab") });

void test(
  "a page's popup opens on the same profile in a tab of its own, and answers the page that opened it",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("popup-opener"), SETTINGS);
    try {
      await open(app, forms.pageUrl("sign-in"), "Signed in to Orchard Lane");
      await open(app, forms.pageUrl("popups"), "Orchard Lane links");
      const tab = tabPage(app, "popups");
      // The page waits for word from its popup, as a page waits for a single sign-on to report.
      await tab.evaluate(() => {
        addEventListener("message", ({ data }) => (document.body.dataset["heard"] = String(data)), {
          once: true,
        });
      });
      const popup = await popupOf(tab, () => tab.evaluate(() => window.open("/account") !== null));
      assert.equal(popup.url(), forms.pageUrl("account"));
      assert.equal(await popup.locator("#state").textContent(), "Signed in");
      // The person drives, so the popup shows at once, with its address in the field.
      const both = ["Orchard Lane links", "Orchard Lane account"];
      await untilStrip(app, both, "Orchard Lane account");
      const field = app.page.getByRole("textbox", { name: say("browser.address") });
      assert.equal(await field.inputValue(), forms.pageUrl("account"));
      assert.equal(await closeOf(app, 0).isDisabled(), false, "the first tab can't close");
      await app.page.getByRole("button", { name: "Orchard Lane links" }).click();
      await untilStrip(app, both, "Orchard Lane links");
      await popup.evaluate(() => window.opener?.postMessage("Signed in", "*"));
      const heard = () => tab.evaluate(() => document.body.dataset["heard"]);
      assert.equal(await until("word from the popup", heard), "Signed in");
      await closesBy(popup, () => popup.evaluate(() => window.close()));
      await untilStrip(app, ["Orchard Lane links"], "Orchard Lane links");
      assert.ok(!addresses(app).includes(forms.pageUrl("account")), "the popup stayed");
    } finally {
      await app.close();
    }
  },
);

void test(
  "a close for a tab that closed by itself meanwhile leaves its neighbour open",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("popup-neighbour"), SETTINGS);
    try {
      await open(app, forms.pageUrl("popups"), "Orchard Lane links");
      const tab = tabPage(app, "popups");
      const first = await popupOf(tab, () => tab.evaluate(() => window.open("/account") !== null));
      const second = await popupOf(tab, () => tab.evaluate(() => window.open("/sign-in") !== null));
      const [links, account, signIn] = [
        "Orchard Lane links",
        "Orchard Lane account",
        "Signed in to Orchard Lane",
      ];
      await untilStrip(app, [links, account, signIn], signIn);
      // The page holds this strip when the person presses Close on the second tab.
      const pressed = await app.page.evaluate(
        async () => (await window.applycalm.getTabState())?.tabs[1]?.id,
      );
      assert.ok(pressed !== undefined, "the second tab has no id");
      await closesBy(first, () => first.evaluate(() => window.close()));
      await untilStrip(app, [links, signIn], signIn);
      await app.page.evaluate(
        (id) => window.applycalm.closePage({ tab: id, yesTo: null }),
        pressed,
      );
      await untilStrip(app, [links, signIn], signIn);
      assert.equal(second.isClosed(), false, "the neighbour closed");
      await closesBy(second, () => closeOf(app, 1).click());
      await untilStrip(app, [links], links);
    } finally {
      await app.close();
    }
  },
);

void test(
  "after the agent read the page, a link to a new tab opens in a tab of its own, as does a window that tab opens, and each can close",
  LIMIT,
  async () => {
    const userData = freshFolder("popup-link");
    // The agent reads the page first, so the relay is on the tab when the person opens the link.
    const calls = [
      { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } },
      { name: "ac_browser_snapshot", arguments: {} },
    ];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(calls)}\n`);
    const app = await startApp(userData, SETTINGS);
    try {
      await send(app.page, say, forms.pageUrl("popups"));
      await shownAt(app.page, /workspace\/\d+/, { timeout: STEP_MS });
      await untilEnded(app.page);
      const tab = tabPage(app, "popups");
      const sent = submits();
      const job = await popupOf(tab, () =>
        tab.getByRole("link", { name: "The job in a new tab" }).click(),
      );
      assert.equal(job.url(), forms.pageUrl("greenhouse"));
      const account = await popupOf(job, () => job.evaluate(() => window.open("/account")));
      assert.equal(account.url(), forms.pageUrl("account"));
      assert.equal(tab.url(), forms.pageUrl("popups"), "the tab left its page");
      const application = "Job Application for Support Engineer at Orchard Lane";
      const three = ["Orchard Lane links", application, "Orchard Lane account"];
      await untilStrip(app, three, "Orchard Lane account");
      await closesBy(job, () => closeOf(app, 1).click());
      await untilStrip(app, ["Orchard Lane links", "Orchard Lane account"], "Orchard Lane account");
      await closesBy(account, () => closeOf(app, 1).click());
      await untilStrip(app, ["Orchard Lane links"], "Orchard Lane links");
      assert.equal(submits(), sent);
    } finally {
      await app.close();
    }
  },
);

void test("a page that opens window after window gets ten tabs, no more", LIMIT, async () => {
  const app = await startApp(freshFolder("popup-many"), SETTINGS);
  try {
    await open(app, forms.pageUrl("popups"), "Orchard Lane links");
    const tab = tabPage(app, "popups");
    const opened = await tab.evaluate(() =>
      Array.from({ length: 12 }, () => window.open("/account") !== null),
    );
    assert.deepEqual(opened, [...Array<boolean>(9).fill(true), false, false, false]);
    const accounts = Array<string>(9).fill("Orchard Lane account");
    await untilStrip(app, ["Orchard Lane links", ...accounts], "Orchard Lane account");
  } finally {
    await app.close();
  }
});

void test(
  "a form the person posts to a new window opens the answer in a tab of its own",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("popup-post"), SETTINGS);
    try {
      await open(app, forms.pageUrl("new-window"), "Orchard Lane quick apply");
      const tab = tabPage(app, "new-window");
      const sent = submits();
      const answer = await popupOf(tab, () =>
        tab.getByRole("button", { name: "Send in a new window" }).click(),
      );
      assert.equal(await answer.title(), "Application received");
      const both = ["Orchard Lane quick apply", "Application received"];
      await untilStrip(app, both, "Application received");
      assert.equal(submits(), sent + 1);
    } finally {
      await app.close();
    }
  },
);

/** Reads the application the page shows until its last run has ended, and gives how. */
async function untilEnded(page: Page): Promise<string | undefined> {
  const deadline = Date.now() + STEP_MS;
  const ended = async (): Promise<string | undefined> => {
    const last = (await endings(page)).at(-1);
    if (last !== undefined && last !== "working") return last;
    if (Date.now() > deadline) throw new Error("The run did not end in time");
    return ended();
  };
  return ended();
}

void test(
  "a form a page posts to a new window during the agent's turn opens nothing and sends nothing",
  LIMIT,
  async () => {
    const userData = freshFolder("popup-agent-post");
    // The job link is the page that posts its form as it loads, which the agent opens.
    const navigate = { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } };
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify([navigate])}\n`);
    const app = await startApp(userData, SETTINGS);
    const sent = submits();
    try {
      await send(app.page, say, `${forms.pageUrl("new-window")}#now`);
      await shownAt(app.page, /workspace\/\d+/, { timeout: STEP_MS });
      await untilEnded(app.page);
      assert.ok(
        forms.requests.some((request) => request.path === "/tried"),
        "the page never tried to post its form",
      );
      assert.equal(submits(), sent);
      const posted = new URL("/applications", forms.pageUrl("new-window")).href;
      assert.ok(!addresses(app).includes(posted), "a tab shows the posted form's answer");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
