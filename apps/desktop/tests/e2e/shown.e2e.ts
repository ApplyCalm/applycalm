// A wait on the app's own page also reviews it as a designer would (AGENTS rule 30).
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, startApp, watchFront } from "./app.ts";
import { plantOffLine, plantSlowFade, plantStillFade } from "./plants.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

void test("a wait fails on a flaw in the app's own page, and not on a site's", LIMIT, async () => {
  const app = await startApp(freshFolder("shown"), { language: "en", appearance: "light" });
  try {
    await shown(app.page.locator("[data-screen]"));
    const field = app.page.getByRole("textbox", { name: "Address" });
    await field.fill(forms.pageUrl("popups"));
    await field.press("Enter");
    await shown(app.page.getByRole("button", { name: "Orchard Lane links" }));
    const site = app.page
      .context()
      .browser()
      ?.contexts()
      .flatMap((context) => context.pages())
      .find((page) => page.url() === forms.pageUrl("popups"));
    assert.ok(site !== undefined, "the tab's page");
    await site.evaluate(plantOffLine);
    await shown(site.locator("#planted"));
    await app.page.evaluate(plantOffLine);
    await assert.rejects(shown(app.page.locator("#planted")), /"Saffron Pay" at .*off one line/);
  } finally {
    await app.close();
  }
});

void test("a wait whose page still moves past the wait's limit fails at once", LIMIT, async () => {
  const app = await startApp(freshFolder("shown-slow"), { language: "en", appearance: "light" });
  try {
    await shown(app.page.locator("[data-screen]"));
    await app.page.evaluate(plantSlowFade);
    await assert.rejects(shown(app.page.locator("#slow"), { timeout: 2000 }), /runs past/);
    await app.page.evaluate(plantStillFade);
    await assert.rejects(shown(app.page.locator("#still"), { timeout: 2000 }), /runs past/);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
