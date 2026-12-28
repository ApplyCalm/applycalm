// What the tab promises a person, and refuses to a site, against the local form server.
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import type { PageName } from "../forms/page-names.ts";
import { startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  type RunningApp,
  shown,
  startApp,
  watchFront,
  shownWhen,
} from "./app.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const SETTINGS = { language: "en", appearance: "light" } as const;

/** Types `address` in the tab's field, and waits until a page with `title` has opened. */
async function open(app: RunningApp, address: string, title: string): Promise<void> {
  const field = app.page.getByRole("textbox", { name: "Address" });
  await field.fill(address);
  await field.press("Enter");
  await shown(app.page.getByRole("button", { name: title }));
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

const pageCount = (app: RunningApp): number =>
  app.page
    .context()
    .browser()
    ?.contexts()
    .flatMap((context) => context.pages()).length ?? 0;

const gets = (page: PageName): number =>
  forms.requests.filter((request) => request.method === "GET" && request.path === `/${page}`)
    .length;

/** A port on the loopback address that nothing listens on. */
function closedPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (address === null || typeof address === "string") reject(new Error("No port"));
        else resolve(address.port);
      });
    });
  });
}

void test("a sign-in is still there after the app restarts", LIMIT, async () => {
  const folder = freshFolder("tab-sign-in");
  const first = await startApp(folder, SETTINGS);
  try {
    await open(first, forms.pageUrl("sign-in"), "Signed in to Orchard Lane");
  } finally {
    await first.close();
  }
  const again = await startApp(folder, SETTINGS);
  try {
    await open(again, forms.pageUrl("account"), "Orchard Lane account");
    const said = await tabPage(again, "account").locator("#state").textContent();
    assert.equal(said, "Signed in");
  } finally {
    await again.close();
  }
});

// A window or a new tab a site opens is a tab of its own (ARCHITECTURE §4.5), in popups.e2e.ts.
void test("a site cannot open a file on this computer", LIMIT, async () => {
  const app = await startApp(freshFolder("tab-refuse"), SETTINGS);
  try {
    await open(app, forms.pageUrl("popups"), "Orchard Lane links");
    const tab = tabPage(app, "popups");
    const before = pageCount(app);
    await tab.getByRole("link", { name: "A file on this computer" }).click();
    assert.equal(tab.url(), forms.pageUrl("popups"), "the tab left the page");
    // The address the person can see is the one the server answers with a GET, last of all.
    await open(app, forms.pageUrl("account"), "Orchard Lane account");
    assert.equal(pageCount(app), before);
  } finally {
    await app.close();
  }
});

void test("a site's request for a permission is refused", LIMIT, async () => {
  const app = await startApp(freshFolder("tab-permission"), SETTINGS);
  try {
    await open(app, forms.pageUrl("popups"), "Orchard Lane links");
    const answers = await tabPage(app, "popups").evaluate(async () => ({
      notification: await Notification.requestPermission(),
      camera: (await navigator.permissions.query({ name: "camera" })).state,
    }));
    assert.deepEqual(answers, { notification: "denied", camera: "denied" });
  } finally {
    await app.close();
  }
});

void test("a page that does not open says so in the page area", LIMIT, async () => {
  const app = await startApp(freshFolder("tab-fail"), SETTINGS);
  try {
    const field = app.page.getByRole("textbox", { name: "Address" });
    await field.fill(`http://127.0.0.1:${await closedPort()}/`);
    await field.press("Enter");
    await shown(app.page.getByText("This page did not open"));
  } finally {
    await app.close();
  }
});

void test("back, forward and reload move between two pages", LIMIT, async () => {
  const app = await startApp(freshFolder("tab-history"), SETTINGS);
  try {
    await open(
      app,
      forms.pageUrl("greenhouse"),
      "Job Application for Support Engineer at Orchard Lane",
    );
    await open(app, forms.pageUrl("account"), "Orchard Lane account");
    await app.page.getByRole("button", { name: "Back" }).click();
    await shown(
      app.page.getByRole("button", {
        name: "Job Application for Support Engineer at Orchard Lane",
      }),
    );
    await app.page.getByRole("button", { name: "Forward" }).click();
    await shown(app.page.getByRole("button", { name: "Orchard Lane account" }));
    const before = gets("account");
    const loaded = tabPage(app, "account").waitForEvent("load");
    await app.page.getByRole("button", { name: "Reload" }).click();
    await loaded;
    assert.ok(gets("account") > before, "reload asked the server for no page");
  } finally {
    await app.close();
  }
});

void test(
  "what the person types stays while the tab's address changes (Next 57)",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("tab-typing"), SETTINGS);
    try {
      await open(
        app,
        forms.pageUrl("greenhouse"),
        "Job Application for Support Engineer at Orchard Lane",
      );
      const field = app.page.getByRole("textbox", { name: "Address" });
      const back = app.page.getByRole("button", { name: "Back" });
      assert.equal(await back.isDisabled(), true);
      await field.fill(forms.pageUrl("account"));
      // The page moves its own address, as a file a load answers with does when it ends.
      await tabPage(app, "greenhouse").evaluate(() => history.pushState(null, "", "/moved"));
      await shownWhen(
        app.page,
        () => document.querySelector("button[aria-label=Back]")?.hasAttribute("disabled") === false,
      );
      assert.equal(await field.inputValue(), forms.pageUrl("account"));
      await field.press("Enter");
      await shown(app.page.getByRole("button", { name: "Orchard Lane account" }));
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
