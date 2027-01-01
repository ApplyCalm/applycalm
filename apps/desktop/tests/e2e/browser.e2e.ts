// The built-in browser as a person uses it, against the local form server.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import {
  freshFolder,
  LIMIT,
  type RunningApp,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
  shownWhen,
} from "./app.ts";
import { tabPage } from "./tab-page.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const TITLE = "Job Application for Support Engineer at Orchard Lane";

void test("the app opens on a new application, with an address to type into", LIMIT, async () => {
  const app = await startApp(freshFolder("browser-start"), { language: "en", appearance: "light" });
  try {
    await setPageSize(app.page, { width: 1280, height: 800 });
    assert.equal(await app.page.locator("h1").textContent(), "New application");
    assert.equal(await app.page.getByText("Nothing in progress").count(), 1);
    // The message box's Send is off with nothing to send. The empty tab has nothing to close.
    assert.equal(await app.page.getByRole("button", { name: "Send" }).isDisabled(), true);
    const browser = app.page.locator("[data-part=browser]");
    assert.equal(await browser.locator('button[aria-label="Close tab"]').count(), 0);
    assert.equal(await browser.locator('button[aria-label="New tab"]').isEnabled(), true);
    await app.page.getByRole("link", { name: "Settings" }).click();
    // Settings opens over the page, on its first section, as T3 Code's does.
    const settings = app.page.getByRole("dialog", { name: "Settings" });
    await shown(settings.getByRole("heading", { name: "Providers" }));
    assert.equal(await app.page.locator("h1").textContent(), "New application");
  } finally {
    await app.close();
  }
});

/** Types the local form's address in the tab's field, and waits until its page has opened. */
async function openForm(app: RunningApp): Promise<void> {
  const address = app.page.getByRole("textbox", { name: "Address" });
  await address.fill(forms.pageUrl("greenhouse"));
  await address.press("Enter");
  await shown(app.page.getByRole("button", { name: TITLE }));
}

// These tests keep the real window's size, so the app's page and the tab share its pixels.
void test("a person opens a job's page in the tab, and nothing is submitted", LIMIT, async () => {
  const app = await startApp(freshFolder("browser-open"), { language: "en", appearance: "light" });
  try {
    const before = forms.requests.length;
    await openForm(app);
    const seen = forms.requests.slice(before);
    const first = seen.at(0);
    assert.deepEqual(first === undefined ? undefined : [first.method, first.path, first.submit], [
      "GET",
      "/greenhouse",
      false,
    ]);
    assert.ok(!seen.some((request) => request.submit), "a request submitted the form");
    const address = app.page.getByRole("textbox", { name: "Address" });
    assert.equal(await address.inputValue(), forms.pageUrl("greenhouse"));
    assert.equal(await app.page.getByRole("button", { name: "Back" }).isDisabled(), true);
    assert.equal(await app.page.getByRole("button", { name: "Reload" }).isDisabled(), false);
    // The tab is a page of its own: it fills the page area, and has none of the app's calls.
    const area = await app.page.locator("[data-part=browser] [data-part=page]").boundingBox();
    const window = await app.page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
    assert.ok(area !== null, "the page area is not on the page");
    const size = { width: Math.round(area.width), height: Math.round(area.height) };
    // The title can arrive before the view is placed, so wait for the tab to take its size.
    await shownWhen(
      tabPage(app, forms.pageUrl("greenhouse")),
      ({ width, height }) => innerWidth === width && innerHeight === height,
      size,
      { timeout: STEP_MS },
    );
    const inside = await tabPage(app, forms.pageUrl("greenhouse")).evaluate(() => ({
      bridge: "applycalm" in window,
    }));
    assert.ok(area.x >= 0 && area.x + area.width <= window.width, "the tab leaves the window");
    assert.ok(area.y >= 0 && area.y + area.height <= window.height, "the tab leaves the window");
    assert.equal(inside.bridge, false, "the site's page can reach the app's calls");
    const notice = tabPage(app, forms.pageUrl("greenhouse")).frameLocator(
      'iframe[title="Privacy notice"]',
    );
    await shown(notice.getByText("Orchard Lane keeps your application for twelve months."));
  } finally {
    await app.close();
  }
});

void test(
  "the tab shows the last title of a page that sets a thousand at once",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("browser-titles"), {
      language: "en",
      appearance: "light",
    });
    try {
      await openForm(app);
      await app.page.evaluate(() => {
        const heard = { states: 0 };
        Object.assign(window, { heard });
        window.applycalm.onTabState(() => {
          heard.states += 1;
        });
      });
      // The app's page hears the tab's titles once a turn, so it gets the last one, not each.
      await tabPage(app, forms.pageUrl("greenhouse")).evaluate(() => {
        for (let count = 1; count <= 1000; count += 1) document.title = `Orchard Lane, ${count}`;
      });
      await shown(app.page.getByRole("button", { name: "Orchard Lane, 1000", exact: true }));
      const heard: unknown = await app.page.evaluate(() => Reflect.get(window, "heard"));
      assert.ok(typeof heard === "object" && heard !== null && "states" in heard);
      const states = Number(heard.states);
      assert.ok(states >= 1 && states < 100, `the app's page heard ${String(states)} states`);
    } finally {
      await app.close();
    }
  },
);

/** Marks the document the tab shows, and gives a reader of the mark, which a reload would lose. */
async function marksDocument(app: RunningApp) {
  const tab = tabPage(app, forms.pageUrl("greenhouse"));
  await tab.evaluate(() => Reflect.set(window, "sameDocument", true));
  return () => tab.evaluate((): unknown => Reflect.get(window, "sameDocument"));
}

// Saved answers takes the page's place, so the pane is drawn again on the way back. Settings
// lies over the page and leaves the pane drawn behind it.
const VISITS = [
  { name: "Saved answers", to: "answers", sign: "No saved answers yet", panes: 0 },
  { name: "Settings", to: "settings/general", sign: "Language", panes: 1 },
] as const;

for (const visit of VISITS)
  void test(`the tab keeps its page while the person visits ${visit.name}`, LIMIT, async () => {
    const app = await startApp(freshFolder(`browser-return-${visit.to.replace("/", "-")}`), {
      language: "en",
      appearance: "light",
    });
    try {
      await openForm(app);
      const marked = await marksDocument(app);
      await app.page.evaluate((to) => {
        location.hash = to;
      }, visit.to);
      await shown(app.page.getByText(visit.sign, { exact: true }).first());
      assert.equal(await app.page.locator("[data-part=browser]").count(), visit.panes);
      await app.page.evaluate(() => {
        location.hash = "workspace";
      });
      await shown(app.page.getByRole("button", { name: TITLE }));
      const address = app.page.getByRole("textbox", { name: "Address" });
      assert.equal(await address.inputValue(), forms.pageUrl("greenhouse"));
      assert.equal(await app.page.getByText("No page open").count(), 0);
      assert.equal(await marked(), true);
    } finally {
      await app.close();
    }
  });

void test("an address the browser may not open is refused, and nothing loads", LIMIT, async () => {
  const app = await startApp(freshFolder("browser-refuse"), {
    language: "en",
    appearance: "light",
  });
  try {
    const address = app.page.getByRole("textbox", { name: "Address" });
    await address.fill("file:///etc/hosts");
    await address.press("Enter");
    await shown(app.page.locator("input[aria-invalid=true]"));
    assert.equal(await app.page.getByText("No page open").count(), 1);
  } finally {
    await app.close();
  }
});

// The bridge's schema refused an address this long before the tab could, and the page gave way
// to the browser's trouble (CodeRabbit on pull request 30).
void test("an address too long to open is refused, and the open page stays", LIMIT, async () => {
  const app = await startApp(freshFolder("browser-long"), { language: "en", appearance: "light" });
  try {
    await openForm(app);
    const marked = await marksDocument(app);
    const address = app.page.getByRole("textbox", { name: "Address" });
    await address.fill(`${forms.pageUrl("greenhouse")}?${"a".repeat(2100)}`);
    await address.press("Enter");
    await shown(app.page.locator("input[aria-invalid=true]"));
    assert.equal(await app.page.getByText("The browser did not answer").count(), 0);
    assert.equal(await app.page.locator("[data-part=browser] [data-part=page]").count(), 1);
    assert.equal(await marked(), true);
  } finally {
    await app.close();
  }
});

// Chrome's own user agent, with no word of the app or of Electron (ARCHITECTURE §4.6).
const CHROME =
  /^Mozilla\/5\.0 \([^)]+\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/\d+\.0\.0\.0 Safari\/537\.36$/;

void test(
  "the tab says it is Chrome in each request, in its page, a frame and a shared worker, and the app's own page does not",
  LIMIT,
  async () => {
    const app = await startApp(freshFolder("browser-agent"), {
      language: "en",
      appearance: "light",
    });
    try {
      const before = forms.requests.length;
      const address = app.page.getByRole("textbox", { name: "Address" });
      await address.fill(forms.pageUrl("who-asks"));
      await address.press("Enter");
      await shown(app.page.getByRole("button", { name: "Page, frame and worker asked" }));
      const seen = forms.requests.slice(before);
      const load = seen.find((request) => request.path === "/who-asks");
      const asked = (start: string) => seen.find((request) => request.path.startsWith(start));
      const said = (by: string) =>
        decodeURIComponent(asked(`/said/${by}/`)?.path.slice(`/said/${by}/`.length) ?? "");
      assert.match(load?.agent ?? "", CHROME);
      // The page, its shared worker and the worker's file name the same browser as the page's load.
      assert.deepEqual(
        {
          page: said("page"),
          worker: said("worker"),
          pageAsked: asked("/said/page/")?.agent,
          workerAsked: asked("/said/worker/")?.agent,
          workerFile: asked("/who-asks-worker.js")?.agent,
          frame: asked("/account")?.agent,
        },
        {
          page: load?.agent,
          worker: load?.agent,
          pageAsked: load?.agent,
          workerAsked: load?.agent,
          workerFile: load?.agent,
          frame: load?.agent,
        },
      );
      // The page's load and its frame's carry the three hints that Chromium itself puts on the
      // page's own requests.
      const own = asked("/said/page/")?.hints;
      assert.match(own?.[0] ?? "", /"Chromium";v="\d+"/);
      assert.match(own?.slice(1).join(" ") ?? "", /^\?0 "(macOS|Windows|Linux)"$/);
      assert.deepEqual(load?.hints, own);
      assert.deepEqual(asked("/account")?.hints, own);
      assert.match(await app.page.evaluate(() => navigator.userAgent), /Electron\//);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
