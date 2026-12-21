// The ends end-words.e2e.ts reads: applications whose first run Codex stopped, each saved again with
// the end of a case, as a run of an earlier session or another agent left it (Next 338).
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Page } from "playwright-core";
import { DATABASE_FILE } from "@applycalm/core/storage";
import { fakeHarnessFile, freshFolder, shown, startApp, STEP_MS } from "./app.ts";
import { send, shownId } from "./job-steps.ts";
import type { Say } from "./messages.ts";

type Saved = Record<string, unknown>;

// Made-up data only (AGENTS.md, rule 8).
const SITE = "apply.workable.example";
const FORM_ID = "4f0c";
const QUESTION = "When could you start at Orchard Lane?";

const later = (iso: string, ms: number) => new Date(Date.parse(iso) + ms).toISOString();
const ended = (reason: string, at: string): Saved => ({ kind: "ended", reason, at });

/** Each case's run: the agent it ran with, then what happened by `end`, when Codex stopped it. */
export const CASES = {
  took: (used: Saved, end: string) => [used, ended("tookControl", end)],
  excluded: (used: Saved, end: string) => [used, ended("excludedCv", end)],
  question: (used: Saved, end: string) => [
    used,
    { kind: "question", number: 1, question: QUESTION, draft: "", saveable: true, at: end },
    ended("notPublic", later(end, 1)),
  ],
  tinyfish: (used: Saved, end: string) => [
    { ...used, openCode: true, model: "openai/sample" },
    ended("tinyfishKey", end),
  ],
  pictures: (used: Saved, end: string) => [
    { ...used, pi: true, model: "openai/sample" },
    ended("picturesUnsupported", end),
  ],
  sent: (used: Saved, end: string) => [
    used,
    { kind: "held", form: FORM_ID, site: SITE, at: end },
    { kind: "heldLetGo", form: FORM_ID, at: later(end, 1) },
    { kind: "heldEnded", form: FORM_ID, sent: true, at: later(end, 2) },
    { ...ended("byPerson", later(end, 3)), sentForm: true },
  ],
} as const;
export type Case = keyof typeof CASES;
export const NAMES = Object.keys(CASES).filter((name): name is Case => name in CASES);

const isSaved = (event: unknown): event is Saved => typeof event === "object" && event !== null;

/** Saves application `id`'s first run again as case `name` left it. */
function saveAs(userData: string, id: string, name: Case): void {
  const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
  try {
    const [first] = db
      .prepare("SELECT id, events_json AS events FROM agent_runs WHERE application_id = ?")
      .all(Number(id));
    assert.ok(first);
    const events: unknown = JSON.parse(String(first["events"]));
    assert.ok(Array.isArray(events));
    const saved = events.filter(isSaved);
    const used = saved.find((event) => event["kind"] === "agentUsed");
    const end = saved.find((event) => event["kind"] === "ended")?.["at"];
    assert.ok(used !== undefined && typeof end === "string");
    const kept = JSON.stringify(CASES[name](used, end));
    db.prepare("UPDATE agent_runs SET events_json = ? WHERE id = ?").run(kept, Number(first["id"]));
  } finally {
    db.close();
  }
}

/**
 * Starts one application for each case from what `postingOf` gives it to send, where Codex stops
 * each first run, then saves each run again as its case left it. Gives each case's application.
 */
export async function savedEnds(
  language: "en" | "ar",
  say: Say,
  postingOf: (name: string) => string,
): Promise<{ readonly userData: string; readonly idOf: (name: Case) => string }> {
  const userData = freshFolder(`end-words-${language}`);
  const stops = NAMES.map(() => ({ calls: [], ended: "interrupted" }));
  writeFileSync(fakeHarnessFile(userData), JSON.stringify({ turns: stops }));
  const app = await startApp(userData, { language, appearance: "light" });
  const ids = new Map<Case, string>();
  try {
    for (const name of NAMES)
      ids.set(name, await stoppedApplication(app.page, say, postingOf(name)));
  } finally {
    await app.close();
  }
  const idOf = (name: Case) => {
    const id = ids.get(name);
    assert.ok(id !== undefined, name);
    return id;
  };
  for (const name of NAMES) saveAs(userData, idOf(name), name);
  return { userData, idOf };
}

/** Starts an application from `sent` on a new application's page, and waits for its stopped run. */
async function stoppedApplication(page: Page, say: Say, sent: string): Promise<string> {
  await page.evaluate(() => {
    location.hash = "#workspace";
  });
  await send(page, say, sent);
  await shown(page.getByText(say("run.ended.stopped"), { exact: true }), { timeout: STEP_MS });
  return shownId(page);
}
