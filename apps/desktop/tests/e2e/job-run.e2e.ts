// The run a job link starts, through the real app, in English and in Arabic (ARCHITECTURE §5): the
// person sends the link, the fake harness opens and reads the job on the local form server, keeps
// it and asks about the employer's site, and the person answers on the card. "Not this site" sends
// the agent to look again, and "This is the employer's site" confirms the host it asked about.
// After the yes, the fit turn proposes one of the person's CVs, or the feed says they have none
// (ARCHITECTURE §7, step 2).
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { startFormServer } from "../forms/server.ts";
import { fakeHarnessFile, freshFolder, LIMIT, startApp, STEP_MS, watchFront } from "./app.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const HOST = new URL(FORM).hostname;
const JOB = {
  company: "Orchard Lane",
  role: "Garden Planner Engineer",
  description: "We make planning software for community gardens.",
  fit: { strengths: ["Five years of front-end work"], gaps: [] },
};
const CALLS = [
  { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } },
  { name: "ac_browser_snapshot", arguments: {} },
  { name: "ac_job_record", arguments: JOB },
  {
    name: "ac_route_propose",
    arguments: {
      kind: "employer_site",
      url: FORM,
      evidence: "Orchard Lane's careers page frames this form.",
    },
  },
  { name: "ac_site_confirm", arguments: { domain: HOST } },
];

/** Sends `text` from the composer of the new application. */
async function send(page: Page, say: Say, text: string): Promise<void> {
  await page.getByRole("textbox", { name: say("composer.label") }).fill(text);
  await page.getByRole("button", { name: say("composer.send") }).click();
}

/** Waits for the site card that asks about the form's address. */
async function siteCard(page: Page, say: Say) {
  const card = page.locator("article").filter({ hasText: say("site.question") });
  await card.getByText(`${new URL(FORM).host}/greenhouse`).waitFor({ timeout: STEP_MS });
  return card;
}

/** The application the page shows, by its id. */
const shownId = (page: Page) => /workspace\/(\d+)/.exec(page.url())?.[1] ?? "";

/** The runs of the application the page shows, read from the workspace. */
const runsShown = async (page: Page) => {
  const view = await page.evaluate((id) => window.applycalm.getJob(id), shownId(page));
  return view.runs;
};

/** The hosts the person confirmed for the application the page shows, read from the workspace. */
const answers = async (page: Page) =>
  (await runsShown(page))
    .flatMap((run) => run.events)
    .filter((event) => event.kind === "siteAnswer");

/** How each run of the application the page shows ended, or that it works. */
const endings = async (page: Page) =>
  (await runsShown(page)).map((run) => {
    const last = run.events.at(-1);
    return last?.kind === "ended" ? `${run.state}: ${last.reason}` : run.state;
  });

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a job link runs to the site card, and the person's answers reach it`,
    LIMIT,
    async () => {
      const userData = freshFolder(`job-run-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(CALLS)}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const say = messagesOf(language);
      try {
        const { page } = app;
        await send(page, say, LINK);
        await page.getByRole("heading", { name: JOB.role }).waitFor({ timeout: STEP_MS });
        await page.getByText(LINK, { exact: true }).waitFor();
        await (await siteCard(page, say)).getByRole("button", { name: say("site.reject") }).click();
        await page.getByText(say("site.refused"), { exact: true }).waitFor({ timeout: STEP_MS });
        // The agent looks again, and the fake asks about the same site, which the person confirms.
        const again = await siteCard(page, say);
        await again.getByRole("button", { name: say("site.confirm") }).click();
        await page.getByText(say("site.confirmed"), { exact: true }).waitFor({ timeout: STEP_MS });
        // The person has no CV, so no fit turn runs, and the feed says so.
        await page.getByText(say("run.ended.noCv")).waitFor({ timeout: STEP_MS });
        assert.deepEqual(
          (await answers(page)).map((event) => event.kind === "siteAnswer" && event.confirmed),
          [false, true],
        );
        // The tab opened the job link, and nothing was ever sent to the form.
        assert.ok(forms.requests.some((request) => request.path === "/employer"));
        assert.equal(
          forms.requests.some((request) => request.submit),
          false,
        );
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a link on LinkedIn starts no run, and the card asks for the company and role",
  LIMIT,
  async () => {
    const userData = freshFolder("job-run-restricted");
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      await send(app.page, say, "https://www.linkedin.com/jobs/view/4012345678");
      const title = say("run.restricted.title", { site: "linkedin.com" });
      await app.page.getByRole("heading", { name: title }).waitFor({ timeout: STEP_MS });
      const find = app.page.getByRole("button", { name: say("run.restricted.find") });
      assert.equal(await find.isDisabled(), true);
      // An off button loses its accent, as the empty message box's off Send does.
      const fill = (button: typeof find) =>
        button.evaluate((element) => getComputedStyle(element).backgroundColor);
      const sendButton = app.page.getByRole("button", { name: say("composer.send") });
      assert.equal(await sendButton.isDisabled(), true);
      assert.equal(await fill(find), await fill(sendButton));
      assert.deepEqual(await app.page.evaluate(() => window.applycalm.listApplications()), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "Stop ends a turn at work, and a second Try again replaces the first, which says Codex stopped",
  LIMIT,
  async () => {
    const userData = freshFolder("job-run-stop");
    // Every turn opens the job, then works until it is stopped.
    const turns = [{ calls: CALLS.slice(0, 1), waits: true }];
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await send(page, say, LINK);
      const stop = page.getByRole("button", { name: say("composer.stop") });
      await stop.click({ timeout: STEP_MS });
      await page.getByText(say("run.ended.byPerson")).waitFor({ timeout: STEP_MS });
      assert.deepEqual(await endings(page), ["ended: byPerson"]);
      // Two presses of Try again: the second turn stops the first, and works on.
      await page.evaluate(async (id) => {
        await Promise.all([window.applycalm.tryJobAgain(id), window.applycalm.tryJobAgain(id)]);
      }, shownId(page));
      await page.getByText(say("run.ended.stopped")).waitFor({ timeout: STEP_MS });
      await stop.waitFor({ timeout: STEP_MS });
      assert.deepEqual(await endings(page), ["ended: byPerson", "failed: stopped", "working"]);
      await stop.click();
      await page.getByText(say("run.ended.byPerson")).nth(1).waitFor({ timeout: STEP_MS });
    } finally {
      await app.close();
    }
  },
);

// Made-up CVs only (AGENTS.md, rule 8), the CV engine's own test file under two names.
const packages = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "packages");
const CV_PDF = [...readFileSync(join(packages, "resume-engine", "tests", "fixtures", "cv.pdf"))];
const FILES = ["maps.pdf", "support.pdf"];
const contact = {
  fullName: "Rana Example",
  email: "rana@example.com",
  phone: null,
  location: null,
};
/** What the import's agent hands back: a CV for each file, both showing one job. */
const IMPORTED = {
  cvs: [
    ["maps.pdf", "Maps", "Map front-end engineer"],
    ["support.pdf", "Support", "Support engineer"],
  ].map(([cvFile, name, title]) => ({
    file: cvFile,
    language: "en",
    name,
    title,
    summary: "",
    contact: { ...contact, links: [] },
    entryIds: ["lumen"],
  })),
  entries: [
    {
      id: "lumen",
      type: "role",
      org: "Lumen Atlas",
      title: "Frontend engineer",
      startDate: "2021-03",
      endDate: null,
      bullets: ["Built the map renderer couriers use in 12 cities."],
      skills: ["TypeScript"],
      files: FILES,
    },
  ],
};
const REASONS = ["It leads with the support work this job asks for"];
/** The import's turn, the job's first turn, then the fit turn, which proposes Support, the second CV. */
const FIT_SCRIPT = {
  turns: [
    { calls: [{ name: "ac_profile_import_propose", arguments: IMPORTED }] },
    { calls: CALLS },
    {
      calls: [
        { name: "ac_resume_list", arguments: {} },
        { name: "ac_resume_propose", arguments: { cv: 2, reasons: REASONS } },
      ],
    },
  ],
};

/** Imports the two CVs through the page's own bridge, as CV import's Save keeps them. */
async function importCvs(page: Page): Promise<void> {
  const saved = await page.evaluate(
    async ({ names, bytes }) => {
      await window.applycalm.startCvImport();
      await window.applycalm.addCvFiles(
        names.map((name) => ({ name, bytes: new Uint8Array(bytes) })),
      );
      await window.applycalm.findCvEntries();
      return window.applycalm.saveCvImport({
        cvs: [
          { file: "maps.pdf", name: "Maps", title: "Map front-end engineer" },
          { file: "support.pdf", name: "Support", title: "Support engineer" },
        ],
        contact: {},
        keep: ["lumen"],
      });
    },
    { names: FILES, bytes: CV_PDF },
  );
  assert.deepEqual(saved, { kind: "saved" });
  // The fit turn's script names Support by the id the workspace gives it.
  const cvs = await page.evaluate(() => window.applycalm.listCvs());
  assert.deepEqual(Object.fromEntries(cvs.map((cv) => [cv.name, cv.id])), {
    Maps: "1",
    Support: "2",
  });
}

/** Sends the job link, confirms the site, and waits for the fit card the next turn shows. */
async function toFitCard(page: Page, say: Say) {
  await send(page, say, LINK);
  await (await siteCard(page, say)).getByRole("button", { name: say("site.confirm") }).click();
  const card = page.locator("article").filter({ hasText: say("fit.title") });
  await card.getByText(REASONS[0] ?? "").waitFor({ timeout: STEP_MS });
  return card;
}

/** The kinds of the events of the application the page shows, the last ones last. */
const kindsShown = async (page: Page) =>
  (await runsShown(page)).flatMap((run) => run.events.map((event) => event.kind));

void test(
  "in en, the fit card proposes a CV after the person's yes, and the header's Tailor and fill keeps the one picked",
  LIMIT,
  async () => {
    const userData = freshFolder("job-run-fit-en");
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(FIT_SCRIPT)}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    const say = messagesOf("en");
    try {
      const { page } = app;
      await importCvs(page);
      const card = await toFitCard(page, say);
      const support = card.getByRole("radio", { name: /Support/ });
      assert.equal(await support.getAttribute("aria-checked"), "true");
      await card.getByText(say("fit.proposed"), { exact: true }).waitFor();
      // The person picks Maps on the card, and the header's main action sends that one.
      await card.getByRole("radio", { name: /Maps/ }).click();
      await page
        .locator("header")
        .getByRole("button", { name: say("fit.tailor") })
        .click();
      await card.getByText(say("fit.chosen"), { exact: true }).waitFor({ timeout: STEP_MS });
      await card.locator("[data-cv]").getByText("Maps").waitFor();
      assert.deepEqual((await kindsShown(page)).slice(-2), ["fit", "cvChoice"]);
      const used = await page.evaluate(() => window.applycalm.listCvs());
      assert.deepEqual(
        used.map((cv) => [cv.name, cv.lastUsedAt !== null]),
        [
          ["Maps", true],
          ["Support", false],
        ],
      );
    } finally {
      await app.close();
    }
  },
);

void test(
  "in ar, the fit card proposes a CV after the person's yes, and Skip moves the application to Archived",
  LIMIT,
  async () => {
    const userData = freshFolder("job-run-fit-ar");
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(FIT_SCRIPT)}\n`);
    const app = await startApp(userData, { language: "ar", appearance: "light" });
    const say = messagesOf("ar");
    try {
      const { page } = app;
      await importCvs(page);
      const card = await toFitCard(page, say);
      await card.getByRole("button", { name: say("fit.skip") }).click();
      await card.getByText(say("fit.skipped"), { exact: true }).waitFor({ timeout: STEP_MS });
      assert.equal(await card.getByRole("radio").count(), 0);
      assert.deepEqual((await kindsShown(page)).slice(-2), ["fit", "skip"]);
      const [skipped] = await page.evaluate(() => window.applycalm.listApplications());
      assert.equal(skipped?.status, "archived");
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);

void test("the form server stops", async () => {
  await forms.close();
});
