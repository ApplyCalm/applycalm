// How the Applications list preview behaves, beyond what the measured pass looks at.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Locator, Page } from "playwright-core";
import { APPLICATIONS } from "../../src/renderer/preview/data/index.ts";
import { freshFolder, LIMIT, openScreen, setPageSize, startApp, watchFront } from "./app.ts";

const neverInFront = watchFront();

/** Each row's role, with the next step it names, or nothing. */
function nextSteps(): string[] {
  return [...document.querySelectorAll("main li")].map((row) => {
    const role = row.querySelector("[data-role]")?.textContent ?? "";
    const next = row.querySelector("[data-next]")?.textContent ?? "";
    return next === "" ? role : `${role}: ${next}`;
  });
}

async function openList(
  name: string,
  screen: string,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const app = await startApp(freshFolder(name), { language: "en", appearance: "light" });
  try {
    await setPageSize(app.page, { width: 1280, height: 800 });
    await openScreen(app.page, screen);
  } catch (error) {
    // An app left open keeps the test file running until the whole run is stopped.
    await app.close();
    throw error;
  }
  return app;
}

void test("only a row that waits on the person names its next step", LIMIT, async () => {
  const app = await openList("applications-next", "applications");
  try {
    assert.deepEqual(await app.page.evaluate(nextSteps), [
      "Frontend Engineer, Maps: Site to confirm",
      "Product Engineer, Payments: Question waiting",
      "UI Engineer: CV to review",
      "Frontend Developer: Fit to review",
      "Senior Frontend Engineer: Ready since 10:52 AM",
      "مطوّر واجهات أمامية",
      "Frontend Engineer, Customer Portal",
      "Design Systems Engineer",
      "Frontend Engineer, Editor",
      "Senior Frontend Engineer",
      "Frontend Engineer",
      "مهندسة واجهات أمامية",
      "UI Developer",
      "Frontend Engineer, Payments",
      "React Developer",
    ]);
  } finally {
    await app.close();
  }
});

void test(
  "a sent application's record shows what was sent and offers nothing that changes it",
  LIMIT,
  async () => {
    const app = await openList("applications-sent", "applications/saltmarsh");
    try {
      const record = app.page.locator("[data-part=record]");
      const headings = await record.locator("h3").allTextContents();
      assert.deepEqual(headings, ["CV sent", "Answers given", "Job description", "Activity"]);
      assert.equal(await record.getByText("Maya-Haddad-CV-Saltmarsh.pdf").count(), 1);
      for (const role of ["textbox", "checkbox", "switch"] as const)
        assert.equal(await record.getByRole(role).count(), 0, role);
      // Besides the status, only Show the CV, which shows what was sent (Questions 25).
      const buttons = record.getByRole("button").or(record.getByRole("combobox"));
      assert.equal(await buttons.count(), 2, "a button besides the status and Show the CV");
      assert.equal(await buttons.first().getAttribute("data-part"), "status");
      const show = record.getByRole("button", { name: "Show the CV" });
      assert.equal(await show.getAttribute("aria-expanded"), "false");
    } finally {
      await app.close();
    }
  },
);

/** The words of each row of the list, by the id of its application. */
const wordsByRow = async (rows: Locator) =>
  new Map(
    await rows.evaluateAll((all) =>
      all.map((row) => {
        const address = row.querySelector("a")?.getAttribute("href") ?? "";
        return [address.slice(address.lastIndexOf("/") + 1), row.textContent] as const;
      }),
    ),
  );

void test(
  "an application chosen in the list is its one selected row, and rows leave out their location beside its record",
  LIMIT,
  async () => {
    const app = await openList("applications-narrow", "applications");
    try {
      const rows = app.page.locator("[data-part=list] li");
      const full = await wordsByRow(rows);
      const missing = APPLICATIONS.filter(
        ({ id, location }) => location !== undefined && full.get(id)?.includes(location) !== true,
      );
      assert.deepEqual(
        missing.map((application) => application.id),
        [],
        "the full list",
      );
      await openScreen(app.page, "applications/pebblestone");
      const selected = app.page.locator("main a[aria-current]");
      assert.equal(await selected.count(), 1);
      assert.equal(
        await selected.locator("[data-role]").textContent(),
        "Frontend Engineer, Payments",
      );
      const box = await selected.boundingBox();
      assert.ok(box !== null && box.y >= 0 && box.y + box.height <= 800, "the row is out of view");
      const narrow = await wordsByRow(rows);
      const shown = APPLICATIONS.filter(
        ({ id, location }) =>
          location !== undefined && narrow.get(id)?.includes(location) !== false,
      );
      assert.deepEqual(
        shown.map((application) => application.id),
        [],
        "beside the record",
      );
    } finally {
      await app.close();
    }
  },
);

/** The role of each row that marks its posting closed. */
function closedRows(): string[] {
  return [...document.querySelectorAll("main li")].flatMap((row) =>
    row.querySelector("[data-posting]") === null
      ? []
      : [row.querySelector("[data-role]")?.textContent ?? ""],
  );
}

/** The record's activity, one line per event: its day, then what happened. */
async function activityOf(page: Page): Promise<string[]> {
  return page
    .locator("[data-part=record] section")
    .filter({ has: page.getByRole("heading", { name: "Activity" }) })
    .locator("li")
    .evaluateAll((items) =>
      items.map((item) => [...item.children].map((part) => part.textContent).join(" ")),
    );
}

void test(
  "a posting that closed before the person applied marks its row and its record, and one that closed after only its record",
  LIMIT,
  async () => {
    const app = await openList("applications-closed", "applications");
    try {
      assert.deepEqual(await app.page.evaluate(closedRows), [
        "Frontend Engineer, Customer Portal",
        "Frontend Engineer, Editor",
      ]);
      const marks = await app.page.locator("main li [data-posting]").allTextContents();
      assert.deepEqual(marks, ["Posting closed", "Posting closed"]);
      await openScreen(app.page, "applications/quillmark");
      const header = app.page.locator("[data-part=record] header");
      assert.equal(await header.locator("[data-posting]").textContent(), "Posting closed");
      assert.deepEqual(await activityOf(app.page), ["Nov 30 Job saved", "Dec 1 Posting closed"]);
      await openScreen(app.page, "applications/copperleaf");
      const row = app.page.locator('main li:has(a[href="#preview/applications/copperleaf"])');
      assert.equal(await row.locator("[data-posting]").count(), 0, "the row");
      const record = app.page.locator("[data-part=record]");
      assert.equal(await record.locator("header [data-posting]").count(), 0, "the header");
      assert.match((await record.locator("[data-part=status]").textContent()) ?? "", /Applied$/);
      assert.deepEqual(await activityOf(app.page), [
        "Nov 17 Job saved",
        "Nov 19 Applied",
        "Nov 28 Posting closed",
      ]);
    } finally {
      await app.close();
    }
  },
);

/** How far each role, in the list and the sidebar, stops short of the page's start edge. */
function rolesShortOfStart(): (readonly [string, number])[] {
  const rtl = getComputedStyle(document.body).direction === "rtl";
  return [...document.querySelectorAll("[data-role]")].map((role) => {
    const range = document.createRange();
    range.selectNodeContents(role);
    const text = range.getBoundingClientRect();
    const box = role.getBoundingClientRect();
    return [role.textContent, rtl ? box.right - text.right : text.left - box.left] as const;
  });
}

void test("a role in the other language starts at the page's start edge", LIMIT, async () => {
  for (const language of ["en", "ar"] as const) {
    const app = await startApp(freshFolder(`applications-roles-${language}`), {
      language,
      appearance: "light",
    });
    try {
      await setPageSize(app.page, { width: 1280, height: 800 });
      await openScreen(app.page, "applications");
      const short = await app.page.evaluate(rolesShortOfStart);
      const other = language === "en" ? /\p{Script=Arabic}/u : /\p{Script=Latin}/u;
      assert.ok(
        short.some(([role]) => other.test(role)),
        "no role in the other language on the page",
      );
      assert.deepEqual(
        short.filter(([, distance]) => distance > 1),
        [],
        language,
      );
    } finally {
      await app.close();
    }
  }
});

void test("the app never came to the front while the tests ran", neverInFront);
