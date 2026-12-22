// A plain http site in the built-in browser, in an app whose Info.plist refuses plain http to
// macOS's own network code. This computer's own addresses are free of that rule, so the site here
// has a name of its own.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { startFormServer } from "../forms/server.ts";
import { freshFolder, LIMIT, shown, startApp, watchFront } from "./app.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const SITE = "jobs.orchard.example";

void test("a plain http page of a named site opens in the tab", LIMIT, async () => {
  const app = await startApp(
    freshFolder("plain-http"),
    { language: "en", appearance: "light" },
    { siteHere: SITE },
  );
  try {
    const page = new URL(forms.pageUrl("greenhouse"));
    page.hostname = SITE;
    const address = app.page.getByRole("textbox", { name: "Address" });
    await address.fill(page.href);
    await address.press("Enter");
    const title = "Job Application for Support Engineer at Orchard Lane";
    await shown(app.page.getByRole("button", { name: title }));
    assert.equal(await address.inputValue(), page.href);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front", neverInFront);
