// What the tests of the usage limit share: turns that end at one, and the reset moved to a time a
// test chooses, since none can wait hours for a real one.
import assert from "node:assert/strict";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { createInstance } from "i18next";
import type { CDPSession, Locator, Page } from "playwright-core";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Appearance, Language } from "../../src/shared/settings.ts";
import { localeOf } from "../../src/renderer/format.ts";
import { whenWords } from "../../src/renderer/when-words.ts";
import { messageResources } from "../../src/shared/languages.ts";
import { fakeHarnessFile, freshFolder, shown, shownWhen, startApp, STEP_MS } from "./app.ts";
import { firstTurnCalls, send, shownId } from "./job-steps.ts";
import type { Say } from "./messages.ts";

const HOUR = 3_600_000;
// Made-up data only (AGENTS.md, rule 8). The agent says it in English whatever the app's language.
export const SAID = "You've hit your usage limit. Try again later.";

export const inHours = (hours: number) => new Date(Date.now() + hours * HOUR);

const i18n = createInstance();
await i18n.init({ resources: messageResources(), lng: "en", ns: ["app"], defaultNS: "app" });

/** `at` in the page's words, in the time zone of this computer (when-words.ts). */
export const whenOf = (at: Date, language: Language) =>
  whenWords(i18n.getFixedT(language), at, new Date(), localeOf(language, "latn"));

/** The line an end at a limit starts with, which gives the time where the agent said one. */
export function endWords(
  say: Say,
  language: Language,
  reset: Date | undefined,
  name = say("settings.providers.names.codex"),
): string {
  return reset === undefined
    ? say("run.ended.usageLimit", { name })
    : say("run.ended.usageLimitAt", { name, when: whenOf(reset, language).when });
}

interface Limited {
  readonly language: Language;
  readonly appearance: Appearance;
  /** When the limit of the first turn resets, or undefined when the agent does not say. */
  readonly resetsAt: Date | undefined;
  /** The form the second turn asks about. */
  readonly form: string;
  /** The turns in place of those two, for more than one application. */
  readonly turns?: readonly [object, ...object[]];
  /** The posting a search finds, where the application starts from words and searches first. */
  readonly finds?: string;
  /** The agent whose account is at its limit, where it is not Codex. */
  readonly cliModel?: `claude/${string}`;
  /** An added account that the person named with the folder of their own Codex. */
  readonly shared?: { readonly id: string; readonly name: string };
}

/** The turns of an application whose first one ends at the limit, and those that then do its work. */
function turnsOf({ resetsAt, form, finds }: Pick<Limited, "resetsAt" | "form" | "finds">) {
  const calls = firstTurnCalls(form);
  const reset = resetsAt === undefined ? {} : { resetsAt: resetsAt.toISOString() };
  const limits = [
    { minutes: 300, usedPercent: 100, ...reset },
    { minutes: 10_080, usedPercent: 41, resetsAt: inHours(80).toISOString() },
  ];
  const atLimit = { limits, limitAt: { said: SAID, ...reset } };
  return finds === undefined
    ? { first: { calls: calls.slice(0, 1), ...atLimit }, later: [{ calls }] }
    : {
        first: { calls: [], ...atLimit },
        later: [{ calls: [], finds: [[finds]], says: finds }, { calls }],
      };
}

/** A Codex signed in with ChatGPT whose first turn ends at the usage limit and whose second goes on. */
export function limitedCodex(
  name: string,
  { language, appearance, cliModel, shared, turns, ...of }: Limited,
) {
  const userData = freshFolder(`limit-${name}`);
  const home = realpathSync(freshFolder(`limit-home-${name}`));
  writeFileSync(join(home, "test-login"), "chatgpt");
  writeFileSync(join(home, "plain-model"), "");
  const { first, later } = turnsOf(of);
  const [own, ...after] = turns ?? [first, ...later];
  const picked = {
    ...(cliModel === undefined ? {} : { cliModel }),
    ...(shared === undefined ? {} : { codexAccounts: [{ ...shared, home }] }),
  };
  const codexPath = fileURLToPath(new URL("../key-codex.ts", import.meta.url));
  const main = join(import.meta.dirname, "limit-main.ts");
  const startWith = (script: readonly object[]) => {
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns: script })}\n`);
    return startApp(
      userData,
      { language, appearance, codexPath, ...picked },
      { CODEX_HOME: home, main },
    );
  };
  return {
    userData,
    home,
    start: () => startWith([own, ...after]),
    /** Starts the app again. A script runs from its top at each start, so only the second turn is left. */
    restart: () => startWith(after),
  };
}

const workspaceOf = (userData: string) =>
  new DatabaseSync(join(userData, "workspace", DATABASE_FILE), { timeout: STEP_MS });

/** Moves the reset application `id` waits for to `at`, as if its hours had gone by. */
export function moveReset(userData: string, id: string, at: Date): void {
  const db = workspaceOf(userData);
  try {
    const [run] = db
      .prepare(
        "SELECT id, events_json AS events FROM agent_runs WHERE application_id = ? ORDER BY id DESC LIMIT 1",
      )
      .all(Number(id));
    assert.ok(run);
    const events = String(run["events"]).replaceAll(
      /("reason":"usageLimit".*?"resetsAt":)"[^"]+"/g,
      `$1${JSON.stringify(at.toISOString())}`,
    );
    db.prepare("UPDATE agent_runs SET events_json = ? WHERE id = ?").run(events, Number(run["id"]));
    db.prepare("UPDATE limit_waits SET due_at = ? WHERE application_id = ?").run(
      at.toISOString(),
      Number(id),
    );
  } finally {
    db.close();
  }
}

/** Starts an application from `link` and waits for its end in `words`. Gives the application. */
export async function reachLimit(page: Page, say: Say, link: string, words: string) {
  await send(page, say, link);
  await shown(page.getByText(words, { exact: true }), { timeout: STEP_MS });
  return shownId(page);
}

/** Opens the application `id`, read anew from the workspace. */
export async function openAnew(page: Page, id: string): Promise<void> {
  await page.evaluate(() => {
    location.hash = "#applications";
  });
  await shown(page.locator("[data-screen=applications]"), { timeout: STEP_MS });
  await page.evaluate((to) => {
    location.hash = `#workspace/${to}`;
  }, id);
}

/** What the page says of the agent that stands in for the one at its limit. */
export const standIn = (page: Page) => page.locator("[data-part=stand-in]");

export const nextLine = (page: Page, words: string) =>
  page.locator("[data-part=limit-next]").getByText(words, { exact: true });

/** The button under the end named `name`, once it takes a press again after the last one. */
export const wayOf = (page: Page, name: string) =>
  page
    .locator("[data-part=limit-ways]")
    .getByRole("button", { name, exact: true, disabled: false });

/** The least room around the words of `button` once they take two lines, as a long day's do. */
export const roomAsWrapped = (button: Locator) =>
  button.evaluate((box) => {
    const row = box.parentElement;
    if (row === null) throw new Error("The button stands in no row.");
    row.style.width = "12rem";
    const words = document.createRange();
    words.selectNodeContents(box);
    const [inner, outer] = [words.getBoundingClientRect(), box.getBoundingClientRect()];
    const around = row.getBoundingClientRect();
    row.style.width = "";
    // Words on one line can widen the button itself, past the row it stands in.
    const [left, right] = [Math.max(outer.left, around.left), Math.min(outer.right, around.right)];
    const sides = [inner.left - left, right - inner.right];
    return Math.min(inner.top - outer.top, outer.bottom - inner.bottom, ...sides);
  });

/** Waits until the keys are on the button named `name`, which took the place of the pressed one. */
export const keysOn = (page: Page, name: string) =>
  shownWhen(page, ({ words }) => document.activeElement?.textContent === words, { words: name });

/** Takes this computer's folders out of what the page shows, as a picture has none (rule 8). */
export async function withoutHome(page: Page): Promise<void> {
  await page.evaluate((home) => {
    // A path goes to its end or the next space, as a command has words after one.
    const made = (text: string) =>
      text
        .split(home)
        .map((part, at) => (at === 0 ? part : part.replace(/^\S*\//, "/Users/sample/bin/")))
        .join("");
    for (const field of document.querySelectorAll("input"))
      if (field.value !== made(field.value)) field.value = made(field.value);
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = texts.nextNode(); node; node = texts.nextNode()) {
      const text = node.nodeValue ?? "";
      if (text !== made(text)) node.nodeValue = made(text);
    }
  }, homedir());
}

const sessions = new WeakMap<Page, CDPSession>();

/**
 * Makes the page `size`, waits until it is laid out and drawn so, and gives the way to a picture of
 * it. One session does all of it, as a picture taken by another gives the page the window's size.
 */
async function drawnAt(page: Page, size: { width: number; height: number }) {
  const session = sessions.get(page) ?? (await page.context().newCDPSession(page));
  sessions.set(page, session);
  await session.send("Emulation.setDeviceMetricsOverride", {
    ...size,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await shownWhen(
    page,
    ({ width, height }) => innerWidth === width && innerHeight === height,
    size,
  );
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  return async (path: string) => {
    const clip = { x: 0, y: 0, ...size, scale: 1 };
    const { data } = await session.send("Page.captureScreenshot", { format: "png", clip });
    writeFileSync(path, Buffer.from(data, "base64"));
  };
}

/** Signs the default account out, as its page in Settings does. */
export async function signOutDefault(page: Page): Promise<void> {
  const outcome = await page.evaluate(async () => {
    const { defaultId } = await window.applycalm.getCodexOverview(null);
    return (await window.applycalm.signOutCodex(null, defaultId)).kind;
  });
  assert.equal(outcome, "signedOut");
}

/** Keeps the page as it stands at both sizes of the review, under `name`, with `at` in view. */
export async function limitShots(page: Page, folder: string, name: string, at?: Locator) {
  mkdirSync(folder, { recursive: true });
  for (const [width, height] of [
    [1280, 768],
    [960, 640],
  ] as const) {
    const pictured = await drawnAt(page, { width, height });
    if (at === undefined)
      await page.locator("[data-part=feed]").evaluate((box) => {
        box.scrollTop = box.scrollHeight;
      });
    else await at.evaluate((one) => one.scrollIntoView({ block: "center" }));
    await withoutHome(page);
    await pictured(join(folder, `${name}-${width}.png`));
  }
}
