// Downloads of the person's tab (ARCHITECTURE §4.5), through the real app: a file a page gives is
// kept in the `downloads` folder of the application whose turn last used the tab, under a name no
// file there has, with no dialog, and nothing is kept before a turn used the tab.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import type { Page } from "playwright-core";
import type { FeedEvent } from "../../src/shared/job.ts";
import { startFormServer } from "../forms/server.ts";
import {
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
  shownAt,
} from "./app.ts";
import { firstTurnCalls, JOB, runsShown, send, siteCard } from "./job-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});

// Made-up data only (AGENTS.md, rule 8).
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
// The form server answers this address with a PDF as an attachment.
const FILE = new URL("/cv.pdf", LINK).href;
const FORM_TITLE = "Job Application for Support Engineer at Orchard Lane";
const say = messagesOf("en");

// Pictures of a download a limit stopped, for the owner.
const shots = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "dist", "e2e", "downloads");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

/** The workspace's folders of applications, and of downloads that are still coming. */
const workspaceOf = (userData: string) => ({
  applications: join(userData, "workspace", "applications"),
  downloading: join(userData, "workspace", "downloading"),
});

/** The files of each application folder's `downloads` folder, by the folder's name. */
function keptIn(userData: string): Record<string, string[]> {
  const { applications } = workspaceOf(userData);
  if (!existsSync(applications)) return {};
  return Object.fromEntries(
    readdirSync(applications).map((dir) => {
      const downloads = join(applications, dir, "downloads");
      return [dir, existsSync(downloads) ? readdirSync(downloads).toSorted() : []];
    }),
  );
}

/** What the downloading folder still holds. */
const stillComing = (userData: string) => {
  const { downloading } = workspaceOf(userData);
  return existsSync(downloading) ? readdirSync(downloading) : [];
};

/** Types `address` in the tab's field and presses Enter, as the person does. */
async function openInTab(page: Page, sayIn: Say, address: string): Promise<void> {
  const field = page.getByRole("textbox", { name: sayIn("browser.address") });
  await field.fill(address);
  await field.press("Enter");
}

type Downloaded = Extract<FeedEvent, { kind: "download" }>;

/** Reads the application the page shows until its runs note `count` downloads, and gives them. */
async function untilDownloads(page: Page, count: number): Promise<object[]> {
  const deadline = Date.now() + STEP_MS;
  const noted = async (): Promise<Downloaded[]> => {
    const runs = await runsShown(page);
    const found = runs.flatMap((run) =>
      run.events.filter((event): event is Downloaded => event.kind === "download"),
    );
    if (found.length >= count) return found;
    if (Date.now() > deadline) throw new Error(`The runs noted ${found.length} downloads in time`);
    return noted();
  };
  return (await noted()).map(({ file, kept, why }) =>
    why === undefined ? { file, kept } : { file, kept, why },
  );
}

/** Waits until the feed shows the line `words` with the file's name `file`. */
async function feedLine(page: Page, words: string, file: string): Promise<void> {
  const line = page.locator("p").filter({ hasText: words }).filter({ hasText: file });
  await shown(line, { timeout: STEP_MS });
}

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a file the person opens in the tab is kept in the application's downloads folder, and a second of that name takes the next name`,
    LIMIT,
    async () => {
      const userData = freshFolder(`downloads-person-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const sayIn = messagesOf(language);
      try {
        const { page } = app;
        await send(page, sayIn, LINK);
        await siteCard(page, sayIn, FORM);
        await openInTab(page, sayIn, FILE);
        await feedLine(page, sayIn("feed.downloaded"), "cv.pdf");
        await openInTab(page, sayIn, FILE);
        await feedLine(page, sayIn("feed.downloaded"), "cv (1).pdf");
        assert.deepEqual(await untilDownloads(page, 2), [
          { file: "cv.pdf", kept: true },
          { file: "cv (1).pdf", kept: true },
        ]);
        const [dir, files] = Object.entries(keptIn(userData))[0] ?? [];
        assert.deepEqual(files, ["cv (1).pdf", "cv.pdf"]);
        const downloads = join(workspaceOf(userData).applications, dir ?? "", "downloads");
        for (const file of files ?? [])
          assert.equal(readFileSync(join(downloads, file), "utf8"), "%PDF-1.4");
        assert.deepEqual(stillComing(userData), []);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a file the application's folder cannot take is noted as not saved, and nothing is left coming",
  LIMIT,
  async () => {
    const userData = freshFolder("downloads-blocked");
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    try {
      const { page } = app;
      await send(page, say, LINK);
      await siteCard(page, say, FORM);
      // A file where the downloads folder belongs, so no folder can be made there.
      const [dir] = Object.keys(keptIn(userData));
      writeFileSync(join(workspaceOf(userData).applications, dir ?? "", "downloads"), "");
      await openInTab(page, say, FILE);
      await feedLine(page, say("feed.notDownloaded"), "cv.pdf");
      assert.deepEqual(await untilDownloads(page, 1), [{ file: "cv.pdf", kept: false }]);
      assert.deepEqual(stillComing(userData), []);
    } finally {
      await app.close();
    }
  },
);

void test(
  "a file with no place to come into is noted as not saved, and the next one is kept",
  LIMIT,
  async () => {
    const userData = freshFolder("downloads-no-place");
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    try {
      const { page } = app;
      await send(page, say, LINK);
      await siteCard(page, say, FORM);
      // A file where the folder for coming downloads belongs, so no folder can be made there.
      const { downloading } = workspaceOf(userData);
      writeFileSync(downloading, "");
      await openInTab(page, say, FILE);
      await feedLine(page, say("feed.notDownloaded"), "cv.pdf");
      assert.deepEqual(await untilDownloads(page, 1), [{ file: "cv.pdf", kept: false }]);
      rmSync(downloading);
      await openInTab(page, say, FILE);
      await feedLine(page, say("feed.downloaded"), "cv.pdf");
      assert.deepEqual(await untilDownloads(page, 2), [
        { file: "cv.pdf", kept: false },
        { file: "cv.pdf", kept: true },
      ]);
    } finally {
      await app.close();
    }
  },
);

for (const language of ["en", "ar"] as const) {
  void test(
    `in ${language}, a file of no declared length that comes past 100 MB is stopped, noted as too large, and nothing is left coming`,
    LIMIT,
    async () => {
      const userData = freshFolder(`downloads-large-${language}`);
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
      const app = await startApp(userData, { language, appearance: "light" });
      const sayIn = messagesOf(language);
      try {
        const { page } = app;
        await send(page, sayIn, LINK);
        await siteCard(page, sayIn, FORM);
        await openInTab(page, sayIn, new URL("/large.bin", LINK).href);
        const size = new Intl.NumberFormat(language, { style: "unit", unit: "megabyte" }).format(
          100,
        );
        await feedLine(page, sayIn("feed.downloadTooLarge", { size }), "large.bin");
        await page.screenshot({ path: join(shots, `${language}-large.png`) });
        assert.deepEqual(await untilDownloads(page, 1), [
          { file: "large.bin", kept: false, why: "tooLarge" },
        ]);
        assert.deepEqual(Object.values(keptIn(userData)), [[]]);
        assert.deepEqual(stillComing(userData), []);
      } finally {
        await app.close();
      }
    },
  );
}

void test(
  "a download the network broke off is cancelled, noted as not saved, and nothing is left coming",
  LIMIT,
  async () => {
    const userData = freshFolder("downloads-broken");
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
    const app = await startApp(userData, { language: "en", appearance: "light" });
    try {
      const { page } = app;
      await send(page, say, LINK);
      await siteCard(page, say, FORM);
      await openInTab(page, say, new URL("/broken.bin", LINK).href);
      await feedLine(page, say("feed.notDownloaded"), "broken.bin");
      assert.deepEqual(await untilDownloads(page, 1), [{ file: "broken.bin", kept: false }]);
      assert.deepEqual(Object.values(keptIn(userData)), [[]]);
      assert.deepEqual(stillComing(userData), []);
    } finally {
      await app.close();
    }
  },
);

const NAVIGATE = { name: "ac_browser_navigate", arguments: { target: { kind: "job-link" } } };
const RECORD = { name: "ac_job_record", arguments: JOB };

for (const [when, calls, kept] of [
  ["before", [NAVIGATE], false],
  ["once", [RECORD, NAVIGATE], true],
] as const) {
  void test(
    `a file the agent opens ${when} the job is recorded is ${kept ? "kept" : "not kept"}, and the run notes it`,
    LIMIT,
    async () => {
      const userData = freshFolder(`downloads-agent-${when}`);
      // The job link answers with the file.
      writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(calls)}\n`);
      const app = await startApp(userData, { language: "en", appearance: "light" });
      try {
        await send(app.page, say, FILE);
        await shownAt(app.page, /workspace\/\d+/, { timeout: STEP_MS });
        assert.deepEqual(await untilDownloads(app.page, 1), [{ file: "cv.pdf", kept }]);
        await feedLine(app.page, say(kept ? "feed.downloaded" : "feed.notDownloaded"), "cv.pdf");
        assert.deepEqual(Object.values(keptIn(userData)), kept ? [["cv.pdf"]] : []);
        assert.deepEqual(stillComing(userData), []);
      } finally {
        await app.close();
      }
    },
  );
}

void test("a file opened in the tab before any turn used it is not kept", LIMIT, async () => {
  const userData = freshFolder("downloads-before");
  const app = await startApp(userData, { language: "en", appearance: "light" });
  try {
    const { page } = app;
    await openInTab(page, say, FILE);
    // The tab opens pages one after another, so once the form shows, the file was answered.
    await openInTab(page, say, FORM);
    await shown(page.getByRole("button", { name: FORM_TITLE }), { timeout: STEP_MS });
    assert.deepEqual(keptIn(userData), {});
    assert.deepEqual(stillComing(userData), []);
  } finally {
    await app.close();
  }
});

/** The page a tab of `app` shows at `address`, as the DevTools connection sees it. */
function pageAt(app: { readonly page: Page }, address: string): Page {
  const pages = app.page
    .context()
    .browser()
    ?.contexts()
    .flatMap((context) => context.pages());
  const tab = pages?.find((candidate) => candidate.url() === address);
  if (tab === undefined) throw new Error(`No page of the app shows ${address}`);
  return tab;
}

void test(
  "a download whose tab closed before it came is cancelled, with nothing logged and nothing left coming",
  LIMIT,
  async () => {
    const userData = freshFolder("downloads-tab-gone");
    const app = await startApp(userData, { language: "en", appearance: "light" });
    try {
      const { page } = app;
      const links = forms.pageUrl("popups");
      await openInTab(page, say, links);
      await shown(page.getByRole("button", { name: "Orchard Lane links" }), { timeout: STEP_MS });
      const tab = pageAt(app, links);
      const opened = tab.waitForEvent("popup", { timeout: STEP_MS });
      await tab.evaluate(() => window.open("/account") !== null);
      const child = await opened;
      await child.waitForLoadState("domcontentloaded", { timeout: STEP_MS });
      await child.evaluate(() => {
        const link = Object.assign(document.createElement("a"), {
          href: "/held.bin",
          download: "",
        });
        document.body.append(link);
        link.click();
      });
      await forms.heldAsked;
      const closed = child.waitForEvent("close", { timeout: STEP_MS });
      await child.evaluate(() => window.close());
      await closed;
      await forms.letHeldGo();
      assert.deepEqual(stillComing(userData), []);
    } finally {
      await app.close();
    }
  },
);

void test("the app never came to the front while the tests ran", neverInFront);
