// What the person sent starts (ARCHITECTURE §5, step 1): a link on LinkedIn or Indeed starts a run
// as any other link, words start a search, and one word the tab may not open starts nothing.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { listApplications } from "@applycalm/core/applications";
import { messagesOf } from "@applycalm/core/messages";
import type { NextTurns } from "../../src/main/job-next.ts";
import { linkToRun, startJob, startSent } from "../../src/main/job-start.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

// Made-up data only (AGENTS.md, rule 8).
const LINKS = [
  "https://orchard-lane.example/careers/support",
  "https://www.linkedin.com/jobs/view/4012345678",
  "https://uk.indeed.com/viewjob?jk=1a2b3c",
];

void test("a link on LinkedIn or Indeed starts an application and its first turn, as any other", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-start-"));
  try {
    const workspace = openWorkspace(folder);
    const turns: string[] = [];
    const next: NextTurns = {
      workspace,
      folder,
      changed: () => undefined,
      playbooks: [],
      appLanguage: () => "en",
      // The turn ends badly here, so nothing follows it.
      runTurn: async (scope: Parameters<NextTurns["runTurn"]>[0]) => {
        turns.push("link" in scope ? scope.link : "a search");
        return false;
      },
      runIfIdle: async () => false,
    };
    for (const link of LINKS) assert.equal((await startJob(next, ` ${link} `)).kind, "started");
    assert.deepEqual(turns, LINKS);
    const kept = await workspace(listApplications);
    assert.deepEqual(new Set(kept.map((row) => row.sourceUrl)), new Set(LINKS));
    assert.deepEqual(
      kept.map((row) => row.status),
      ["in_progress", "in_progress", "in_progress"],
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("text that is no link starts nothing", () => {
  assert.deepEqual(linkToRun("Orchard Lane, support engineer"), { kind: "notLink" });
  assert.deepEqual(linkToRun("file:///Users/rana/cv.pdf"), { kind: "notLink" });
});

void test("words start an application with no link, the words its first message, and a search turn", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-start-"));
  try {
    const workspace = openWorkspace(folder);
    const tasks: string[] = [];
    const next: NextTurns = {
      workspace,
      folder,
      changed: () => undefined,
      playbooks: [],
      appLanguage: () => "en",
      // The search ends badly here, so no turn follows it.
      runTurn: async (scope) => {
        tasks.push("search" in scope ? scope.turn.task : "a job turn");
        return false;
      },
      runIfIdle: async () => false,
    };
    const started = await startSent(next, " Orchard Lane, support engineer\n");
    assert.equal(started.kind, "started");
    const [kept] = await workspace(listApplications);
    assert.deepEqual(
      [kept?.sourceUrl, kept?.roleTitle, kept?.company, kept?.status],
      [null, null, null, "in_progress"],
    );
    const messages = await workspace(messagesOf(kept?.id ?? 0));
    assert.deepEqual(
      messages.map((message) => message.text),
      ["Orchard Lane, support engineer"],
    );
    assert.equal(tasks.length, 1);
    assert.match(tasks[0] ?? "", /\{"words":"Orchard Lane, support engineer"\}$/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

void test("from the message box a link starts its run as before, and a file's address starts nothing", async () => {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-job-start-"));
  try {
    const workspace = openWorkspace(folder);
    const turns: string[] = [];
    const next: NextTurns = {
      workspace,
      folder,
      changed: () => undefined,
      playbooks: [],
      appLanguage: () => "en",
      runTurn: async (scope) => {
        turns.push("link" in scope ? scope.link : "a search");
        return false;
      },
      runIfIdle: async () => false,
    };
    assert.deepEqual(await startSent(next, "file:///Users/rana/cv.pdf"), { kind: "notLink" });
    assert.deepEqual(await workspace(listApplications), []);
    assert.equal((await startSent(next, LINKS[0] ?? "")).kind, "started");
    assert.deepEqual(turns, [LINKS[0]]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
