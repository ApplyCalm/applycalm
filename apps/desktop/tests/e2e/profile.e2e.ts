// How the My profile preview and its entry form behave, beyond what the measured pass looks at.
import assert from "node:assert/strict";
import { test } from "node:test";
import { WORKING_ON } from "../../src/renderer/preview/data/index.ts";
import { findEntry, PROFILE } from "../../src/renderer/preview/data/profile.ts";
import { freshFolder, LIMIT, openScreen, setPageSize, shown, startApp, watchFront } from "./app.ts";

const neverInFront = watchFront();
const ENGLISH = { language: "en", appearance: "light" } as const;
const ARABIC = { language: "ar", appearance: "light" } as const;
const USUAL = { width: 1280, height: 800 } as const;

/** Every profile entry an English CV in the preview cites, such as "Corvid Studio · Storefront". */
function citedEntries(): string[] {
  const sources = WORKING_ON.flatMap((application) => application.feed)
    .flatMap((item) => (item.kind === "cv" && item.language === "en" ? item.sections : []))
    .flatMap((section) => section.lines)
    .flatMap((line) => (line.change === undefined ? [] : [line.change.source]));
  return [...new Set(sources)].toSorted();
}

void test("every entry a CV cites is in the profile", LIMIT, async () => {
  const app = await startApp(freshFolder("profile-entries"), ENGLISH);
  try {
    await setPageSize(app.page, USUAL);
    await openScreen(app.page, "profile");
    const listed = await app.page
      .locator("[data-entry]")
      .evaluateAll((entries) => entries.map((entry) => entry.getAttribute("data-entry") ?? ""));
    const cited = citedEntries();
    assert.ok(cited.length > 0, "no CV cites an entry");
    assert.deepEqual(
      cited.filter((entry) => !listed.includes(entry)),
      [],
    );
  } finally {
    await app.close();
  }
});

void test("an entry's Edit opens its form, filled with that entry", LIMIT, async () => {
  const app = await startApp(freshFolder("profile-form"), ENGLISH);
  try {
    await setPageSize(app.page, USUAL);
    await openScreen(app.page, "profile");
    await app.page.locator('[data-entry="Corvid Studio · Clinic booking"] a').click();
    await shown(app.page.locator('[data-screen="profile/clinic-booking"]'));
    assert.equal(await app.page.getByLabel("Name", { exact: true }).inputValue(), "Clinic booking");
    assert.match(
      await app.page.getByLabel("What you did").inputValue(),
      /booking flow for 30 dental clinics/,
    );
    // The page names the entry once, in the field that changes it.
    assert.equal(await app.page.getByText("Clinic booking", { exact: true }).count(), 0);
  } finally {
    await app.close();
  }
});

void test("in Arabic, each language the person speaks is a line of its own", LIMIT, async () => {
  const app = await startApp(freshFolder("profile-languages"), ARABIC);
  try {
    await setPageSize(app.page, USUAL);
    await openScreen(app.page, "profile");
    const languages = app.page.locator("dl > div").filter({ hasText: "اللغات" }).locator("li");
    assert.deepEqual(await languages.allTextContents(), PROFILE.contact?.languages);
  } finally {
    await app.close();
  }
});

void test("in Arabic, the form holds the entry as it is written", LIMIT, async () => {
  const app = await startApp(freshFolder("profile-form-ar"), ARABIC);
  const found = findEntry("clinic-booking");
  assert.ok(found !== undefined, "no clinic-booking entry");
  try {
    await setPageSize(app.page, USUAL);
    await openScreen(app.page, "profile/clinic-booking");
    const values = await app.page
      .getByRole("textbox")
      .evaluateAll((boxes) =>
        boxes.map((box) =>
          box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement ? box.value : "",
        ),
      );
    const { name, text, skills } = found.entry;
    assert.deepEqual(values, [name, text, skills.join(", ")]);
  } finally {
    await app.close();
  }
});

/** How far the form's Save button sits below its last field, and whether the page header holds it. */
function saveUnderFields(): { readonly gap: number; readonly inHeader: boolean } {
  const save = document.querySelector("form button[type=submit]");
  const fields = document.querySelectorAll(
    "form :is(textarea, input:not([type=checkbox]), [role=checkbox])",
  );
  if (save === null || fields.length === 0) throw new Error("The form has no Save or no field");
  const lastBottom = Math.max(...[...fields].map((field) => field.getBoundingClientRect().bottom));
  return {
    gap: save.getBoundingClientRect().top - lastBottom,
    inHeader: save.closest("header") !== null,
  };
}

void test("an entry's Save sits just under the form's last field", LIMIT, async () => {
  const app = await startApp(freshFolder("profile-save"), ENGLISH);
  try {
    await setPageSize(app.page, USUAL);
    await openScreen(app.page, "profile/clinic-booking");
    const { gap, inHeader } = await app.page.evaluate(saveUnderFields);
    assert.equal(inHeader, false, "Save sits in the page header");
    assert.ok(gap >= 0 && gap <= 48, `Save sits ${gap} px below the last field`);
  } finally {
    await app.close();
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
