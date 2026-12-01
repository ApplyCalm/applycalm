// The built-in browser as a person uses it, against the local form server.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, setPageSize, startApp, watchFront } from "./app.ts";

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
    await app.page.getByRole("link", { name: "Settings" }).click();
    await app.page.getByRole("radiogroup", { name: "Language" }).waitFor();
    assert.equal(await app.page.locator("h1").textContent(), "Settings");
  } finally {
    await app.close();
  }
});

void test("a person opens a job's page in the tab, and nothing is submitted", LIMIT, async () => {
  const app = await startApp(freshFolder("browser-open"), { language: "en", appearance: "light" });
  try {
    await setPageSize(app.page, { width: 1280, height: 800 });
    const address = app.page.getByRole("textbox", { name: "Address" });
    const before = forms.requests.length;
    await address.fill(forms.pageUrl("greenhouse"));
    await address.press("Enter");
    await app.page.getByRole("button", { name: TITLE }).waitFor();
    const seen = forms.requests.slice(before);
    assert.deepEqual(seen.at(0), { method: "GET", path: "/greenhouse", submit: false });
    assert.ok(!seen.some((request) => request.submit), "a request submitted the form");
    assert.equal(await address.inputValue(), forms.pageUrl("greenhouse"));
    assert.equal(await app.page.getByRole("button", { name: "Back" }).isDisabled(), true);
    assert.equal(await app.page.getByRole("button", { name: "Reload" }).isDisabled(), false);
    // The tab is a page of its own: it fills the page area, and has none of the app's calls.
    const pages = app.page
      .context()
      .browser()
      ?.contexts()
      .flatMap((context) => context.pages());
    const tab = pages?.find((page) => page.url() === forms.pageUrl("greenhouse"));
    assert.ok(tab !== undefined, "no page of the app shows the tab");
    const inside = await tab.evaluate(() => ({
      width: innerWidth,
      height: innerHeight,
      bridge: "applycalm" in window,
    }));
    const area = await app.page.locator("[data-part=browser] [data-part=page]").boundingBox();
    assert.deepEqual(
      { width: inside.width, height: inside.height },
      { width: Math.round(area?.width ?? 0), height: Math.round(area?.height ?? 0) },
    );
    assert.equal(inside.bridge, false, "the site's page can reach the app's calls");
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
    await app.page.locator("input[aria-invalid=true]").waitFor();
    assert.equal(await app.page.getByText("No page open").count(), 1);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
