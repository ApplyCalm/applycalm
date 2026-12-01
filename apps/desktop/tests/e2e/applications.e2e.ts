// How the Applications list preview behaves, beyond what the measured pass looks at.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Page } from "playwright-core";
import { freshFolder, LIMIT, openScreen, setPageSize, startApp, watchFront } from "./app.ts";

const neverInFront = watchFront();

/** Each group's heading as its word and its count. */
function groups(): string[] {
  return [...document.querySelectorAll("main h2")].map((heading) =>
    [...heading.querySelectorAll(":scope > span")].map((part) => part.textContent).join(" "),
  );
}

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
  await setPageSize(app.page, { width: 1280, height: 800 });
  await openScreen(app.page, screen);
  return app;
}

void test(
  "the list groups applications by status, those waiting on the person first",
  LIMIT,
  async () => {
    const app = await openList("applications-groups", "applications");
    try {
      assert.deepEqual(await app.page.evaluate(groups), [
        "Needs you 4",
        "Ready to submit 1",
        "In progress 1",
        "Inbox 2",
        "Applied 4",
        "Interview 1",
        "Archived 1",
      ]);
    } finally {
      await app.close();
    }
  },
);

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

void test("an application chosen in the list is its one selected row", LIMIT, async () => {
  const app = await openList("applications-selected", "applications/pebblestone");
  try {
    const selected = app.page.locator("main a[aria-current]");
    assert.equal(await selected.count(), 1);
    assert.equal(
      await selected.locator("[data-role]").textContent(),
      "Frontend Engineer, Payments",
    );
    const box = await selected.boundingBox();
    assert.ok(box !== null && box.y >= 0 && box.y + box.height <= 800, "the row is out of view");
  } finally {
    await app.close();
  }
});

/** How far each role, in the list and the sidebar, stops short of the page's start edge. */
function rolesShortOfStart(): Record<string, number> {
  const rtl = getComputedStyle(document.body).direction === "rtl";
  const short: Record<string, number> = {};
  for (const role of document.querySelectorAll("[data-role]")) {
    const range = document.createRange();
    range.selectNodeContents(role);
    const text = range.getBoundingClientRect();
    const box = role.getBoundingClientRect();
    short[role.textContent ?? ""] = rtl ? box.right - text.right : text.left - box.left;
  }
  return short;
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
      const short = Object.entries(await app.page.evaluate(rolesShortOfStart));
      assert.ok(short.length > 0, "no role on the page");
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
