// What the tests of the usage limit share: turns that end at one, and the reset moved to a time a
// test chooses, since none can wait hours for a real one.
import assert from "node:assert/strict";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import type { Page } from "playwright-core";
import { DATABASE_FILE } from "@applycalm/core/storage";
import type { Appearance, Language } from "../../src/shared/settings.ts";
import { clockOrDay, localeOf } from "../../src/renderer/format.ts";
import { fakeHarnessFile, freshFolder, setPageSize, shown, startApp, STEP_MS } from "./app.ts";
import { attachmentShot } from "./fit-steps.ts";
import { firstTurnCalls, send, shownId } from "./job-steps.ts";
import type { Say } from "./messages.ts";

const HOUR = 3_600_000;
// Made-up data only (AGENTS.md, rule 8). The agent says it in English whatever the app's language.
export const SAID = "You've hit your usage limit. Try again later.";

export const inHours = (hours: number) => new Date(Date.now() + hours * HOUR);

/** `at` as the page words it, in the time zone of this computer. */
export const timeOf = (at: Date, language: Language) =>
  clockOrDay(at, new Date(), localeOf(language, "latn"));

/** The words at `key`, whose name ends in At for a time of today and in On for another day's. */
export const wordsAt = (say: Say, key: string, at: Date, language: Language) => {
  const today = at.toDateString() === new Date().toDateString();
  return say(`limits.${key}${today ? "At" : "On"}`, { time: timeOf(at, language) });
};

interface Limited {
  readonly language: Language;
  readonly appearance: Appearance;
  /** When the limit of the first turn resets, or undefined when the agent does not say. */
  readonly resetsAt: Date | undefined;
  /** The form the second turn asks about. */
  readonly form: string;
}

/** A Codex signed in with ChatGPT whose first turn ends at the usage limit and whose second goes on. */
export function limitedCodex(name: string, { language, appearance, resetsAt, form }: Limited) {
  const userData = freshFolder(`limit-${name}`);
  const home = realpathSync(freshFolder(`limit-home-${name}`));
  writeFileSync(join(home, "test-login"), "chatgpt");
  writeFileSync(join(home, "plain-model"), "");
  const calls = firstTurnCalls(form);
  const reset = resetsAt === undefined ? {} : { resetsAt: resetsAt.toISOString() };
  const limits = [
    { minutes: 300, usedPercent: 100, ...reset },
    { minutes: 10_080, usedPercent: 41, resetsAt: inHours(80).toISOString() },
  ];
  const limitAt = { said: SAID, ...reset };
  const atLimit = { calls: calls.slice(0, 1), limits, limitAt };
  const codexPath = fileURLToPath(new URL("../key-codex.ts", import.meta.url));
  const main = join(import.meta.dirname, "wake-main.ts");
  const startWith = (turns: readonly object[]) => {
    writeFileSync(fakeHarnessFile(userData), `${JSON.stringify({ turns })}\n`);
    return startApp(userData, { language, appearance, codexPath }, { CODEX_HOME: home, main });
  };
  return {
    userData,
    start: () => startWith([atLimit, { calls }]),
    /** Starts the app again. A script runs from its top at each start, so only the second turn is left. */
    restart: () => startWith([{ calls }]),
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

/** Starts an application from `link` and waits for the end at the limit. Gives the application. */
export async function reachLimit(page: Page, say: Say, link: string): Promise<string> {
  await send(page, say, link);
  const name = say("settings.providers.names.codex");
  await shown(page.getByText(say("run.ended.usageLimit", { name })), { timeout: STEP_MS });
  await shown(page.getByText(SAID, { exact: true }));
  return shownId(page);
}

export const resetLine = (page: Page) => page.locator("[data-part=limit-reset]");

/** Keeps the page as it stands at both sizes of the review, under `name`. */
export async function limitShots(page: Page, folder: string, name: string): Promise<void> {
  mkdirSync(folder, { recursive: true });
  for (const [width, height] of [
    [1280, 768],
    [960, 640],
  ] as const) {
    await setPageSize(page, { width, height });
    await page.locator("[data-part=feed]").evaluate((box) => {
      box.scrollTop = box.scrollHeight;
    });
    await attachmentShot(page, join(folder, `${name}-${width}.png`));
  }
}
