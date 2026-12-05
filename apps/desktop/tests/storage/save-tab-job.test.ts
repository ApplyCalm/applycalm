// Save this job from the browser toolbar (PRD, Journey B step 1; §6.2): on restricted sites
// records only the address and tab title into Inbox without starting a run; on other sites starts
// an application run.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { TabState } from "@applycalm/browser-engine/tab";
import { listApplications } from "@applycalm/core/applications";
import { runsOf } from "@applycalm/core/runs";
import { moveApplication } from "@applycalm/core/tracking";
import { goOn } from "../../src/main/job-next.ts";
import { saveTabJob } from "../../src/main/save-tab-job.ts";
import { openWorkspace } from "../../src/main/workspace.ts";

const tab = (address: string, title: string, failed?: string, loading = false): TabState => ({
  address,
  title,
  canGoBack: false,
  canGoForward: false,
  loading,
  ...(failed === undefined ? {} : { failed }),
  tabs: [{ title, address }],
  shown: 0,
});

async function inFolder<A>(body: (folder: string) => Promise<A>): Promise<A> {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-save-tab-"));
  try {
    return await body(folder);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

void test("no open page, a failed page, or a non-web address saves nothing", () =>
  inFolder(async (folder) => {
    const workspace = openWorkspace(folder);
    const started: string[] = [];
    const changed: number[] = [];
    for (const current of [
      null,
      tab("", ""),
      tab("about:blank", "New tab"),
      tab("file:///etc/passwd", "Secret"),
      tab("https://orchard-lane.example/jobs/1", "Job", "ERR_NAME_NOT_RESOLVED"),
      tab("https://orchard-lane.example/jobs/1", "Job", undefined, true),
      tab("https://user:pass@orchard-lane.example/jobs/1", "Job"),
    ]) {
      const result = await saveTabJob({
        currentTab: () => current,
        busy: () => false,
        workspace,
        start: async (link) => {
          started.push(link);
          return { kind: "started", application: 99 };
        },
        changed: (id) => changed.push(id),
      });
      assert.deepEqual(result, { kind: "none" });
    }
    assert.deepEqual(started, []);
    assert.deepEqual(changed, []);
    assert.deepEqual(await workspace(listApplications), []);
  }));

void test("on LinkedIn or Indeed, Save this job records only URL and title in Inbox with no run (PRD §6.2)", () =>
  inFolder(async (folder) => {
    const workspace = openWorkspace(folder);
    const started: string[] = [];
    const changed: number[] = [];
    const result = await saveTabJob({
      currentTab: () =>
        tab("https://www.linkedin.com/jobs/view/987654", "  Staff Engineer - Orchard Lane  "),
      busy: () => false,
      workspace,
      start: async (link) => {
        started.push(link);
        return { kind: "started", application: 99 };
      },
      changed: (id) => changed.push(id),
    });
    assert.equal(result.kind, "saved");
    if (result.kind !== "saved") throw new Error("expected saved");
    const apps = await workspace(listApplications);
    assert.equal(apps.length, 1);
    const [saved] = apps;
    assert.equal(String(saved?.id), result.application);
    assert.equal(saved?.status, "inbox");
    assert.equal(saved?.sourceUrl, "https://www.linkedin.com/jobs/view/987654");
    assert.equal(saved?.roleTitle, "Staff Engineer - Orchard Lane");
    assert.equal(saved?.company, null);
    assert.deepEqual(started, []);
    assert.deepEqual(changed, [saved?.id]);
    assert.deepEqual(await workspace(runsOf(Number(result.application))), []);
  }));

void test("on an allowed site, Save this job starts a run with the page address and tab title", () =>
  inFolder(async (folder) => {
    const workspace = openWorkspace(folder);
    const started: { readonly link: string; readonly title: string | null }[] = [];
    const result = await saveTabJob({
      currentTab: () =>
        tab("https://orchard-lane.example/careers/support", "Support Engineer at Orchard Lane"),
      busy: () => false,
      workspace,
      start: async (link, title) => {
        started.push({ link, title: title ?? null });
        return { kind: "started", application: 12 };
      },
      changed: () => undefined,
    });
    assert.deepEqual(result, { kind: "started", application: "12" });
    assert.deepEqual(started, [
      {
        link: "https://orchard-lane.example/careers/support",
        title: "Support Engineer at Orchard Lane",
      },
    ]);
  }));

void test("a blank tab title becomes null and a long title is capped at 200 characters", () =>
  inFolder(async (folder) => {
    const workspace = openWorkspace(folder);
    const blank = await saveTabJob({
      currentTab: () => tab("https://indeed.com/viewjob?jk=abc", "   "),
      busy: () => false,
      workspace,
      start: async () => ({ kind: "notLink" }),
      changed: () => undefined,
    });
    assert.equal(blank.kind, "saved");
    const longTitle = "A".repeat(250);
    const long = await saveTabJob({
      currentTab: () => tab("https://indeed.com/viewjob?jk=def", longTitle),
      busy: () => false,
      workspace,
      start: async () => ({ kind: "notLink" }),
      changed: () => undefined,
    });
    assert.equal(long.kind, "saved");
    const apps = await workspace(listApplications);
    const titles = apps.map((row) => row.roleTitle);
    assert.ok(titles.includes(null));
    assert.ok(titles.includes("A".repeat(200)));
  }));

void test("Save this job refuses to interrupt a working turn", () =>
  inFolder(async (folder) => {
    const workspace = openWorkspace(folder);
    const started: string[] = [];
    const result = await saveTabJob({
      currentTab: () => tab("https://orchard-lane.example/careers/1", "Designer"),
      busy: () => true,
      workspace,
      start: async (link) => {
        started.push(link);
        return { kind: "started", application: 1 };
      },
      changed: () => undefined,
    });
    assert.deepEqual(result, { kind: "none" });
    assert.deepEqual(started, []);
    assert.deepEqual(await workspace(listApplications), []);
  }));

void test("moving a restricted-site Inbox job to in_progress does not start a jobTurn on it", () =>
  inFolder(async (folder) => {
    const workspace = openWorkspace(folder);
    const saved = await saveTabJob({
      currentTab: () => tab("https://www.linkedin.com/jobs/view/987654", "Staff Engineer"),
      busy: () => false,
      workspace,
      start: async () => ({ kind: "notLink" }),
      changed: () => undefined,
    });
    assert.equal(saved.kind, "saved");
    if (saved.kind !== "saved") throw new Error("expected saved");
    const id = Number(saved.application);
    await workspace(moveApplication(id, "in_progress"));
    let ran = 0;
    await goOn(
      {
        workspace,
        folder,
        changed: () => undefined,
        playbooks: [],
        runTurn: async () => {
          ran += 1;
          return true;
        },
        runIfIdle: async () => {
          ran += 1;
          return true;
        },
      },
      id,
      "https://www.linkedin.com/jobs/view/987654",
    );
    assert.equal(ran, 0);
  }));
