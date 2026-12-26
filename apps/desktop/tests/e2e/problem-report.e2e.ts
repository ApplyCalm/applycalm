// Report a problem: from Settings, from the notice of an error and from the command palette. The
// person writes, reads what the app found in it, and their browser gets it. The hidden run writes
// each link it would open and each copy to a file, so no test opens GitHub.
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts problem-report
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { saveProfile } from "@applycalm/core/profile";
import { storageLayer } from "@applycalm/core/storage";
import { Effect } from "effect";
import type { Page } from "playwright-core";
import { listed } from "../../src/renderer/format.ts";
import {
  freshFolder,
  LIMIT,
  openSettings,
  setPageSize,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { messagesOf, type Say } from "./messages.ts";

const neverInFront = watchFront();
const shots = join(import.meta.dirname, "../../dist/e2e/problem-report");
rmSync(shots, { recursive: true, force: true });
mkdirSync(shots, { recursive: true });

// Made-up data only (AGENTS.md, rule 8).
const COMPANY = "Kestrel Maps";
const PERSON = {
  fullName: "Mona Haddad",
  email: "mona@example.com",
  phone: "+20 100 555 0123",
  location: "Cairo",
  links: [],
  workAuthorization: [],
  preferences: {},
  headline: null,
  notice: null,
  languages: [],
};

/** Saves a made-up profile and one application in the workspace of `userData`, before the app. */
async function withPerson(userData: string): Promise<void> {
  const workspace = join(userData, "workspace");
  mkdirSync(workspace);
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* saveProfile(PERSON);
      yield* addApplication({
        company: COMPANY,
        roleTitle: "Support Engineer",
        location: null,
        sourceUrl: "https://jobs.example.com/kestrel-maps",
        status: "inbox",
      });
    }).pipe(Effect.provide(storageLayer(workspace)), Effect.scoped),
  );
}

const dialogOf = (page: Page, say: Say) =>
  page.getByRole("dialog", { name: say("report.title"), exact: true });
const field = (page: Page, say: Say, key: string) =>
  dialogOf(page, say).getByRole("textbox", { name: say(key), exact: true });
const button = (page: Page, say: Say, key: string) =>
  dialogOf(page, say).getByRole("button", { name: say(key), exact: true });

/** The dialog, with its reads done: the details are in their field. */
async function opened(page: Page, say: Say) {
  await shown(dialogOf(page, say), { timeout: STEP_MS });
  await shown(field(page, say, "report.details").and(page.locator(":enabled")));
}
const says = (page: Page, say: Say, key: string, values?: Readonly<Record<string, string>>) =>
  shown(dialogOf(page, say).getByText(say(key, values), { exact: true }), { timeout: STEP_MS });
const saysNot = (page: Page, say: Say, key: string) =>
  shown(dialogOf(page, say).getByText(say(key), { exact: true }), { state: "hidden" });

const linksOf = (userData: string): readonly URL[] => {
  const file = join(userData, "opened-links");
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, "utf8").split("\n");
  return lines.filter((line) => line !== "").map((line) => new URL(line));
};
/** The title and the text of the last issue the browser got. */
function lastIssue(userData: string) {
  const link = linksOf(userData).at(-1);
  assert.ok(link !== undefined);
  assert.equal(link.origin + link.pathname, NEW_ISSUE);
  return { title: link.searchParams.get("title"), body: link.searchParams.get("body") };
}
const NEW_ISSUE = "https://github.com/ApplyCalm/applycalm/issues/new";

async function openInSettings(page: Page, say: Say): Promise<void> {
  await openSettings(page, "data");
  await page.getByRole("button", { name: say("settings.data.report"), exact: true }).click();
  await opened(page, say);
}

const WORDS = {
  en: {
    title: "Add job does nothing",
    clean: "I pressed Add job. Nothing showed.",
    named: "I pasted https://jobs.example.com/kestrel for Kestrel Maps and pressed Add job twice.",
  },
  ar: {
    title: "زر إضافة وظيفة لا يعمل",
    clean: "ضغطت على زر إضافة وظيفة ولم يظهر شيء.",
    named: "ألصقت https://jobs.example.com/kestrel لشركة Kestrel Maps وضغطت على إضافة وظيفة مرتين.",
  },
} as const;

/**
 * Types into "What happened" and presses Open in one step of the page, before the pause after which
 * the app reads the text, so the press itself has to find what is in it. The second press of a double
 * click comes as the warning shows, before anyone could read it.
 */
const typeAndPress = (page: Page, say: Say, words: string) =>
  field(page, say, "report.happened").evaluate(
    async (area, { typed, open, warning }) => {
      if (!(area instanceof HTMLTextAreaElement)) throw new Error("No field to type in");
      area.setRangeText(typed);
      area.dispatchEvent(new Event("input", { bubbles: true }));
      await Promise.resolve();
      const press = () =>
        [...document.querySelectorAll("button")].find((one) => one.textContent === open)?.click();
      const second = new MutationObserver(() => {
        const alerts = [...document.querySelectorAll("[role=alert]")];
        if (!alerts.some((one) => one.textContent === warning)) return;
        second.disconnect();
        press();
      });
      second.observe(document.body, { childList: true, characterData: true, subtree: true });
      press();
    },
    { typed: words, open: say("report.open"), warning: say("report.readFirst") },
  );

/** The person is told what the text may hold before it goes, and still sends it when they press. */
async function warnsOnce(page: Page, say: Say, of: keyof typeof WORDS, userData: string) {
  await button(page, say, "report.open").click();
  await says(page, say, "report.untitled");
  await field(page, say, "report.titleField").fill(WORDS[of].title);
  await typeAndPress(page, say, `${COMPANY}, ${PERSON.email}`);
  await says(page, say, "report.readFirst");
  const kinds = listed([say("report.kinds.email"), say("report.kinds.company")], of);
  await says(page, say, "report.mayHold", { kinds });
  await shown(button(page, say, "report.open").and(page.locator(":enabled")));
  await says(page, say, "report.readFirst");
  assert.deepEqual(linksOf(userData), []);
  await button(page, say, "report.open").click();
  await says(page, say, "report.opened");
  const { title, body: text } = lastIssue(userData);
  const body = text ?? "";
  assert.equal(title, WORDS[of].title);
  assert.ok(body.startsWith(`### ${say("report.happened")}\n\n${COMPANY}, ${PERSON.email}`), body);
  assert.match(body, /\n```text\nApplyCalm: \S+\nElectron: [\s\S]*\nLast errors: none\n```$/);
  assert.ok(!body.includes(PERSON.fullName) && !body.includes(userData), body);
}

/** What the person changes and deletes is what goes. */
async function sendsWhatIsLeft(page: Page, say: Say, of: keyof typeof WORDS, userData: string) {
  await field(page, say, "report.happened").fill(WORDS[of].clean);
  await field(page, say, "report.details").fill("");
  await button(page, say, "report.open").click();
  await says(page, say, "report.opened");
  assert.deepEqual(lastIssue(userData), {
    title: WORDS[of].title,
    body: `### ${say("report.happened")}\n\n${WORDS[of].clean}`,
  });
  await button(page, say, "report.copy").click();
  await says(page, say, "report.copied");
  assert.equal(
    readFileSync(join(userData, "copied"), "utf8"),
    `${WORDS[of].title}\n\n### ${say("report.happened")}\n\n${WORDS[of].clean}`,
  );
}

/** A report too long for an address says so first, then goes by the clipboard with its title. */
async function longGoesByCopy(page: Page, say: Say, userData: string): Promise<void> {
  const long = "a".repeat(5000);
  await field(page, say, "report.happened").fill(long);
  await says(page, say, "report.tooLong");
  const before = linksOf(userData).length;
  const noClipboard = join(userData, "no-clipboard");
  writeFileSync(noClipboard, "");
  await button(page, say, "report.open").click();
  await says(page, say, "report.noCopy");
  await button(page, say, "report.copy").click();
  await says(page, say, "report.notCopied");
  assert.equal(linksOf(userData).length, before);
  rmSync(noClipboard);
  await button(page, say, "report.open").click();
  await says(page, say, "report.openedPasting");
  assert.equal(lastIssue(userData).body, null);
  assert.ok(readFileSync(join(userData, "copied"), "utf8").endsWith(long));
}

/** Closed and opened again, the draft is there. Clear takes it, and the details come back. */
async function keepsUntilCleared(page: Page, say: Say, of: keyof typeof WORDS): Promise<void> {
  await field(page, say, "report.happened").fill(WORDS[of].clean);
  await saysNot(page, say, "report.tooLong");
  await page.keyboard.press("Escape");
  await shown(dialogOf(page, say), { state: "hidden" });
  // Escape closed the dialog alone. Settings is still open under it.
  await page.getByRole("button", { name: say("settings.data.report"), exact: true }).click();
  await opened(page, say);
  assert.equal(await field(page, say, "report.titleField").inputValue(), WORDS[of].title);
  assert.equal(await field(page, say, "report.happened").inputValue(), WORDS[of].clean);
  assert.equal(await field(page, say, "report.details").inputValue(), "");
  await button(page, say, "report.clear").click();
  assert.equal(await field(page, say, "report.titleField").inputValue(), "");
  assert.match(await field(page, say, "report.details").inputValue(), /^ApplyCalm: /);
}

for (const language of ["en", "ar"] as const)
  void test(`in ${language}, a report from Settings goes as it was written`, LIMIT, async () => {
    const say = messagesOf(language);
    const userData = freshFolder(`report-${language}`);
    await withPerson(userData);
    const app = await startApp(userData, { language, appearance: "light" });
    try {
      const { page } = app;
      await openInSettings(page, say);
      await warnsOnce(page, say, language, userData);
      await sendsWhatIsLeft(page, say, language, userData);
      await longGoesByCopy(page, say, userData);
      writeFileSync(join(userData, "no-browser"), "");
      await field(page, say, "report.happened").fill(WORDS[language].clean);
      await saysNot(page, say, "report.tooLong");
      await button(page, say, "report.open").click();
      await says(page, say, "report.noBrowser");
      await keepsUntilCleared(page, say, language);
      await button(page, say, "report.close").click();
      await shown(dialogOf(page, say), { state: "hidden" });
    } finally {
      await app.close();
    }
  });

const SIZES = { wide: { width: 1280, height: 860 }, small: { width: 960, height: 640 } } as const;

interface Pictured {
  readonly language: keyof typeof WORDS;
  readonly appearance: "light" | "dark";
}

/** Whether the box that scrolls in the dialog shows all of `part`, as it stands now. */
const inView = (part: Element): boolean => {
  const own = part.getBoundingClientRect();
  let box = part.parentElement;
  while (box !== null && getComputedStyle(box).overflowY !== "auto") box = box.parentElement;
  const seen = box?.getBoundingClientRect();
  return seen !== undefined && own.top >= seen.top && own.bottom <= seen.bottom;
};

/** What a person knows before any scroll, and before they press Open on GitHub. */
async function saysFirst(page: Page, say: Say): Promise<void> {
  const dialog = dialogOf(page, say);
  // A person with a security problem reads where it goes before they write it in public.
  const security = dialog.getByText(say("report.security"), { exact: true });
  assert.equal(await security.evaluate(inView), true, "The private way is out of view");
  // That technical details go along, and that they can be edited, stands over what scrolls.
  const intro = say("report.intro");
  assert.ok(intro.toLowerCase().includes(say("report.details").toLowerCase()), intro);
  await shown(dialog.getByText(intro, { exact: true }));
  const label = dialog.getByText(say("report.details"), { exact: true });
  assert.equal(await label.evaluate(inView), true, "The technical details start out of view");
  assert.equal(
    await button(page, say, "report.open").locator("svg.lucide-external-link").count(),
    1,
  );
}

/** The notice and the dialog at both sizes, with what a person would have typed. */
async function pictures(page: Page, say: Say, { language, appearance }: Pictured): Promise<void> {
  const name = `${language}-${appearance}`;
  const notice = page.locator("[data-part=error-notice]");
  await shown(notice);
  // The run's own folder names the person at this computer, so the pictures get a made-up one.
  await notice.locator("bdi").evaluate((file, made) => {
    file.textContent = made;
  }, "/Users/mona/Library/Application Support/ApplyCalm/logs/errors.log");
  for (const [size, box] of Object.entries(SIZES)) {
    await setPageSize(page, box);
    await shown(notice);
    await attachmentShot(page, join(shots, `${name}-${size}-notice.png`));
  }
  await notice.getByRole("button", { name: say("errors.report"), exact: true }).click();
  await opened(page, say);
  await field(page, say, "report.titleField").fill(WORDS[language].title);
  await field(page, say, "report.happened").fill(WORDS[language].named);
  const kinds = listed([say("report.kinds.link"), say("report.kinds.company")], language);
  await says(page, say, "report.mayHold", { kinds });
  for (const [size, box] of Object.entries(SIZES)) {
    await setPageSize(page, box);
    await shown(dialogOf(page, say));
    await saysFirst(page, say);
    await attachmentShot(page, join(shots, `${name}-${size}-dialog.png`));
  }
}

for (const [language, appearance] of [
  ["en", "light"],
  ["en", "dark"],
  ["ar", "light"],
  ["ar", "dark"],
] as const)
  void test(
    `in ${language} and ${appearance}, the notice and the palette open the report of an error`,
    LIMIT,
    async () => {
      const say = messagesOf(language);
      const userData = freshFolder(`report-error-${language}-${appearance}`);
      await withPerson(userData);
      const app = await startApp(userData, { language, appearance }, { APPLYCALM_FAIL: "moves" });
      try {
        const { page } = app;
        await page.goto("applycalm://app/index.html#applications");
        await pictures(page, say, { language, appearance });
        // The error stays in view behind its report, and Close gives the focus back to its button.
        const notice = page.locator("[data-part=error-notice]");
        assert.equal(await notice.count(), 1);
        // The error's kind, class and place, and nothing of its message or of a folder.
        const details = await field(page, say, "report.details").inputValue();
        assert.match(
          details,
          /\nLast errors:\n\S+Z uncaughtException Error\n {2}(?:chunks\/[\w-]+|main)\.js:\d+:\d+/,
        );
        assert.ok(!details.includes("made-up") && !details.includes("/Users"), details);
        await button(page, say, "report.close").click();
        await shown(dialogOf(page, say), { state: "hidden" });
        const report = { name: say("errors.report"), exact: true };
        await shown(notice.getByRole("button", report).and(page.locator(":focus")));
        // The log and Your data stay one press away for a person who wants no report.
        const data = { name: say("errors.openData"), exact: true };
        assert.equal(await notice.getByRole("link", data).count(), 1);
        const log = { name: say("errors.showFile"), exact: true };
        assert.equal(await notice.getByRole("button", log).count(), 1);

        await page.keyboard.press("ControlOrMeta+k");
        const search = page.getByRole("dialog").getByRole("combobox");
        await shown(search);
        await search.fill("GitHub");
        await shown(page.getByRole("option", { name: say("settings.data.report"), exact: true }));
        await page.keyboard.press("Enter");
        await opened(page, say);
        const title = field(page, say, "report.titleField");
        assert.equal(await title.inputValue(), WORDS[language].title);
        await shown(title.and(page.locator(":focus")));
      } finally {
        await app.close();
      }
    },
  );

void test("the app stayed in the background", neverInFront);
