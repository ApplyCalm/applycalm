// The live Applications page on the workspace's own applications (PRD, Screens; DESIGN.md, A row
// of the Applications list). The preview's list is tested in applications.e2e.ts.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication, type NewApplication, recordJob } from "@applycalm/core/applications";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { append, endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import { SqlClient } from "effect/sql";
import type { Page } from "playwright-core";
import {
  freshFolder,
  LIMIT,
  setPageSize,
  shown,
  shownWhen,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { messagesOf } from "./messages.ts";

const neverInFront = watchFront();

async function openApplications(page: Page, name: string): Promise<void> {
  await setPageSize(page, { width: 1280, height: 800 });
  await page.locator("[data-part=sidebar]").getByRole("link", { name }).click();
  await shown(page.locator('[data-screen="applications"]'), { timeout: STEP_MS });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, with no application yet the page says what one is, and Add job starts one`,
    LIMIT,
    async () => {
      const app = await startApp(freshFolder(`applications-empty-${language}`), {
        language,
        appearance: "light",
      });
      const say = messagesOf(language);
      try {
        await openApplications(app.page, say("frame.applications"));
        await shown(app.page.getByText(say("applications.none"), { exact: true }), {
          timeout: STEP_MS,
        });
        await app.page.getByRole("button", { name: say("applications.addJob") }).click();
        await shown(app.page.locator('[data-screen="workspace"]'), { timeout: STEP_MS });
      } finally {
        await app.close();
      }
    },
  );
}

// Made-up data only (AGENTS.md, rule 8).
const KESTREL: NewApplication = {
  company: "Kestrel Maps",
  roleTitle: "Frontend Engineer, Maps",
  location: "Remote",
  sourceUrl: "http://127.0.0.1:1/kestrel-maps/frontend",
  status: "needs_you",
};
/** What a job the agent has not read yet goes by in every list: its link. */
const BY_LINK = "127.0.0.1:1/orchard-lane/support";
const UNREAD: NewApplication = {
  company: null,
  roleTitle: null,
  location: null,
  sourceUrl: `http://${BY_LINK}`,
  status: "inbox",
};

const FILLING: NewApplication = {
  company: "Orchard Lane",
  roleTitle: "Support Engineer",
  location: null,
  sourceUrl: "http://127.0.0.1:1/orchard-lane/support-engineer",
  status: "in_progress",
};
const SENT: NewApplication = { ...FILLING, roleTitle: "Billing Analyst", status: "applied" };
const SETTLED: NewApplication = { ...FILLING, roleTitle: "Garden Planner", status: "in_progress" };

/** Keeps `applications` in the app's own workspace folder in `folder`, and gives their ids. */
async function seed(folder: string, applications: readonly NewApplication[]) {
  const workspace = join(folder, "workspace");
  mkdirSync(workspace);
  return Effect.runPromise(
    Effect.provide(Effect.all(applications.map(addApplication)), storageLayer(workspace)),
  );
}

/** The roles in the sidebar's Working on, in its order. */
const workingOnRoles = (page: Page) =>
  page.locator("[data-part=sidebar] nav[aria-labelledby] li [data-role]").allTextContents();

async function brokenCvs(folder: string) {
  const [missing, damaged, healthy] = await seed(folder, [KESTREL, SETTLED, FILLING]);
  if (missing === undefined || damaged === undefined || healthy === undefined)
    throw new Error("Missing application");
  const workspace = join(folder, "workspace");
  const prepare = Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = "2026-12-18T08:00:00.000Z";
    const waiting = yield* startRun(missing, "codex");
    yield* sql.withTransaction(append(waiting, [{ kind: "tailor", cv: 99, patches: [], at }]));
    yield* endRun(waiting, "ended");
    const dir = yield* recordJob(workspace, damaged, {
      company: "Orchard Lane",
      role: "Garden Planner",
      description: "Plan gardens.",
      language: "en",
    });
    const approved = yield* startRun(damaged, "codex");
    yield* sql.withTransaction(
      append(approved, [{ kind: "tailorApproved", kept: [], file: "resume.pdf", at }]),
    );
    yield* endRun(approved, "ended");
    return dir;
  });
  const dir = await Effect.runPromise(Effect.provide(prepare, storageLayer(workspace)));
  writeFileSync(join(workspace, dir, "resume.json"), "{");
  return { missing, damaged, healthy };
}

void test("Working on still opens other jobs with unreadable CVs in en light", LIMIT, async () => {
  const folder = freshFolder("unreadable-cvs-en-light");
  const { missing, damaged, healthy } = await brokenCvs(folder);
  const app = await startApp(folder, { language: "en", appearance: "light" });
  try {
    const { page } = app;
    await setPageSize(page, { width: 1280, height: 800 });
    for (const id of [missing, damaged])
      await assert.rejects(page.evaluate((key) => window.applycalm.getJob(key), String(id)));
    const job = (id: number) =>
      page.locator(`[data-part=sidebar] nav[aria-labelledby] a[href="#workspace/${id}"]`);
    const row = job(healthy);
    await shown(row, { timeout: STEP_MS });
    await page.screenshot({
      path: join(import.meta.dirname, "../../dist/e2e/working-cvs/en-light.png"),
    });
    assert.deepEqual((await workingOnRoles(page)).toSorted(), [
      "Frontend Engineer, Maps",
      "Garden Planner",
      "Support Engineer",
    ]);
    const say = messagesOf("en");
    assert.deepEqual(await job(missing).locator("[data-next]").allTextContents(), [
      say("status.needsYou"),
    ]);
    assert.equal(await job(damaged).locator("[data-next]").count(), 0);
    await page.evaluate(
      (application) => window.applycalm.moveApplication({ application, status: "ready" }),
      String(damaged),
    );
    await shown(job(damaged).getByText(say("status.ready"), { exact: true }));
    await row.click();
    await shown(page.getByRole("heading", { name: "Support Engineer" }));
    assert.equal((await workingOnRoles(page)).length, 3);
  } finally {
    await app.close();
  }
});

void test(
  "Working on lists the applications the agent works on, each linked to its Workspace, and one moved out leaves it",
  LIMIT,
  async () => {
    const folder = freshFolder("applications-working-on");
    const ids = await seed(folder, [KESTREL, SENT, UNREAD, SETTLED, FILLING]);
    const [kestrel, , , settled] = ids;
    if (kestrel === undefined || settled === undefined) throw new Error("No application kept");
    await Effect.runPromise(
      Effect.provide(keepPostingAnswer(settled, "closed"), storageLayer(join(folder, "workspace"))),
    );
    const app = await startApp(folder, { language: "en", appearance: "light" });
    try {
      const { page } = app;
      await setPageSize(page, { width: 1280, height: 800 });
      const sidebar = page.locator("[data-part=sidebar] nav[aria-labelledby]");
      await shown(sidebar.locator("li").nth(1), { timeout: STEP_MS });
      assert.deepEqual((await workingOnRoles(page)).toSorted(), [
        "Frontend Engineer, Maps",
        "Support Engineer",
      ]);
      assert.equal(await sidebar.locator("p > span").nth(1).textContent(), "2");
      const row = sidebar.getByRole("link", { name: /Frontend Engineer, Maps/ });
      assert.equal(await row.getAttribute("href"), `#workspace/${kestrel}`);
      // Moved out of work from no page of its own, the row leaves at once (Questions 16).
      await page.evaluate(
        (application) => window.applycalm.moveApplication({ application, status: "applied" }),
        String(kestrel),
      );
      await shown(sidebar.locator("li").nth(1), { state: "detached", timeout: STEP_MS });
      assert.deepEqual(await workingOnRoles(page), ["Support Engineer"]);
    } finally {
      await app.close();
    }
  },
);

/** Each group's heading, and each row's role and company, in the order the page shows them. */
function listed(): string[] {
  return [...document.querySelectorAll("main h2, main li")].map((part) =>
    part.tagName === "H2"
      ? `# ${[...part.querySelectorAll(":scope > span")].map((s) => s.textContent).join(" ")}`
      : (part.querySelector("[data-role]")?.textContent ?? ""),
  );
}

void test(
  "the page lists the kept applications by status, a row at work opens the Workspace, and any other its record",
  LIMIT,
  async () => {
    const folder = freshFolder("applications-rows");
    // The app's own workspace folder, which it makes on its first start.
    const workspace = join(folder, "workspace");
    mkdirSync(workspace);
    await Effect.runPromise(
      Effect.provide(
        Effect.all([addApplication(KESTREL), addApplication(UNREAD)]),
        storageLayer(workspace),
      ),
    );
    const app = await startApp(folder, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      await openApplications(app.page, say("frame.applications"));
      await shown(app.page.locator("main li").nth(1), { timeout: STEP_MS });
      assert.deepEqual(await app.page.evaluate(listed), [
        "# Needs you 1",
        "Frontend Engineer, Maps",
        "# Inbox 1",
        BY_LINK,
      ]);
      // A row the agent works on opens the Workspace, and any other its record (Questions 16).
      await app.page
        .locator("main")
        .getByRole("link", { name: /Frontend Engineer, Maps/ })
        .click();
      await shown(
        app.page.locator("[data-part=agent] h1").filter({ hasText: "Frontend Engineer, Maps" }),
        { timeout: STEP_MS },
      );
      await openApplications(app.page, say("frame.applications"));
      await app.page.locator("main").getByRole("link", { name: BY_LINK }).click();
      const record = app.page.locator('section[data-part="record"]');
      await shown(record.getByRole("heading", { name: say("start.newApplication") }), {
        timeout: STEP_MS,
      });
      assert.deepEqual(await record.locator("ol li span:last-child").allTextContents(), [
        say("record.saved"),
      ]);
      assert.equal(await record.getByText(say("record.job"), { exact: true }).count(), 0);
      await shown(app.page.locator('main a[aria-current="true"]').filter({ hasText: BY_LINK }));
    } finally {
      await app.close();
    }
  },
);

void test(
  "an unread application row whose posting closed starts its second line with no leading dot",
  LIMIT,
  async () => {
    const folder = freshFolder("applications-unread-meta");
    const [unreadId] = await seed(folder, [{ ...UNREAD, status: "in_progress" }]);
    if (unreadId === undefined) throw new Error("No unread application kept");
    await Effect.runPromise(
      Effect.provide(
        keepPostingAnswer(unreadId, "closed"),
        storageLayer(join(folder, "workspace")),
      ),
    );
    const app = await startApp(folder, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      await openApplications(app.page, say("frame.applications"));
      const row = app.page.locator("main li a").filter({ hasText: BY_LINK });
      await shown(row.getByText(say("posting.closed")), { timeout: STEP_MS });
      assert.equal(await row.locator("span.rounded-full").count(), 0);
    } finally {
      await app.close();
    }
  },
);

void test("search filters applications and Pin / Snooze organize records", LIMIT, async () => {
  const folder = freshFolder("applications-search-pin-snooze");
  await seed(folder, [
    {
      company: "Orchard Lane",
      roleTitle: "Systems Designer",
      location: "Berlin",
      sourceUrl: "https://orchard-lane.example/jobs/1",
      status: "applied",
    },
    {
      company: "Cedar Works",
      roleTitle: "Frontend Engineer",
      location: "Remote",
      sourceUrl: "https://cedar.example/jobs/2",
      status: "inbox",
    },
  ]);
  const app = await startApp(folder, { language: "en", appearance: "light" });
  const say = messagesOf("en");
  try {
    await openApplications(app.page, say("frame.applications"));
    const search = app.page.getByRole("searchbox", { name: say("applications.searchLabel") });
    await shown(search);
    await search.fill("Berlin");
    await shownWhen(
      app.page,
      () =>
        ![...document.querySelectorAll("main li a")].some((el) =>
          (el.textContent ?? "").includes("Frontend Engineer"),
        ),
    );
    await shown(app.page.locator("main li a").filter({ hasText: "Systems Designer" }));
    assert.equal(
      await app.page.locator("main li a").filter({ hasText: "Frontend Engineer" }).count(),
      0,
    );
    await search.press("Escape");
    await shown(app.page.locator("main li a").filter({ hasText: "Frontend Engineer" }));

    await app.page.locator("main li a").filter({ hasText: "Systems Designer" }).click();
    const record = app.page.locator('section[data-part="record"]');
    await shown(record.getByRole("button", { name: say("record.pin") }));
    await record.getByRole("button", { name: say("record.pin") }).click();
    await shown(app.page.getByRole("heading", { name: new RegExp(say("applications.pinned")) }));

    await record.getByRole("combobox", { name: say("record.snooze") }).click();
    await app.page.getByRole("option", { name: say("record.snoozeWeek") }).click();
    await shown(app.page.getByRole("heading", { name: new RegExp(say("applications.snoozed")) }));
  } finally {
    await app.close();
  }
});

void test(
  "a posting that says a line twice shows the new one alone once it is read again",
  LIMIT,
  async () => {
    const folder = freshFolder("applications-posting-twice");
    const [job] = await seed(folder, [SENT]);
    if (job === undefined) throw new Error("Missing application");
    const workspace = join(folder, "workspace");
    const reads = (...paragraphs: readonly string[]) => {
      const about = { company: "Orchard Lane", role: "Billing Analyst", language: "en" };
      const posting = { ...about, description: paragraphs.join("\n\n") };
      return Effect.runPromise(
        Effect.provide(recordJob(workspace, job, posting), storageLayer(workspace)),
      );
    };
    await reads("Indoor", "Indoor");
    const app = await startApp(folder, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      await openApplications(app.page, say("frame.applications"));
      await app.page.locator("main li a").filter({ hasText: "Billing Analyst" }).click();
      const record = app.page.locator('section[data-part="record"]');
      const said = record
        .locator("section")
        .filter({ hasText: say("record.job") })
        .locator("[lang] > *");
      await shown(said.first());
      assert.deepEqual(await said.allTextContents(), ["Indoor", "Indoor"]);
      await reads("Outdoor");
      // The record reads itself again after a change of its application.
      await record.getByRole("button", { name: say("record.pin") }).click();
      await shown(record.getByText("Outdoor", { exact: true }));
      assert.deepEqual(await said.allTextContents(), ["Outdoor"]);
    } finally {
      await app.close();
    }
  },
);

void test(
  "the sidebar can open an archived match outside the Applications page filter",
  LIMIT,
  async () => {
    const folder = freshFolder("applications-sidebar-filter");
    await seed(folder, [KESTREL, { ...SENT, company: "وَاحة", status: "archived" }]);
    const app = await startApp(folder, { language: "ar", appearance: "light" });
    const say = messagesOf("ar");
    try {
      const { page } = app;
      await openApplications(page, say("frame.applications"));
      const filter = page.getByRole("searchbox", { name: say("applications.searchLabel") });
      await shown(filter);
      await filter.fill("Kestrel");
      await shown(page.locator("main li").filter({ hasText: "Billing Analyst" }), {
        state: "detached",
      });
      const sidebar = page.locator("[data-part=sidebar-dock]");
      const search = sidebar.getByRole("searchbox", { name: say("frame.searchLabel") });
      assert.equal(await search.count(), 1);
      await search.fill("واحة");
      const result = sidebar.getByRole("link", { name: /Billing Analyst/ });
      await shown(result);
      assert.equal(await filter.inputValue(), "Kestrel");
      await result.press("Enter");
      await shown(page.getByRole("heading", { name: "Billing Analyst" }));
      assert.equal(await result.getAttribute("aria-current"), "page");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
