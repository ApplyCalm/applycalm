// Save this job from the browser toolbar (PRD, Journey B step 1): it starts an application run
// from the shown page, on LinkedIn or Indeed as on any other site.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TabState } from "@applycalm/browser-engine/tab";
import type { StartsAs } from "../../src/main/job-start.ts";
import { oneAtATime } from "../../src/main/one-at-a-time.ts";
import { saveTabJob } from "../../src/main/save-tab-job.ts";

interface Started {
  readonly link: string;
  readonly title: string | null;
  readonly search: number | null;
  /** The application whose page it was saved from. */
  readonly from?: number;
}

const tab = (address: string, title: string, failed?: string, loading = false): TabState => ({
  address,
  title,
  canGoBack: false,
  canGoForward: false,
  loading,
  ...(failed === undefined ? {} : { failed }),
  tabs: [{ id: 1, title, address, visit: 1 }],
  shown: 0,
  look: "system",
});

/** Presses Save this job on `current`, and notes what it started and whom it told. */
async function save(current: TabState | null, search: number | null = null, open?: number) {
  const started: Started[] = [];
  const changed: number[] = [];
  const services = {
    saving: oneAtATime(),
    currentTab: () => current,
    openJob: () => open,
    start: async (link: string, as: StartsAs) => {
      const { roleTitle: title = null, search: into = null, from } = as;
      started.push({ link, title, search: into, ...(from === undefined ? {} : { from }) });
      return { kind: "started" as const, application: 12 };
    },
    changed: (id: number) => changed.push(id),
  };
  const result = await saveTabJob(services, search);
  return { result, started, changed };
}

void test("no open page, a failed page, or a non-web address saves nothing", async () => {
  for (const current of [
    null,
    tab("", ""),
    tab("about:blank", "New tab"),
    tab("file:///etc/passwd", "Secret"),
    tab("https://orchard-lane.example/jobs/1", "Job", "ERR_NAME_NOT_RESOLVED"),
    tab("https://orchard-lane.example/jobs/1", "Job", undefined, true),
    tab("https://user:pass@orchard-lane.example/jobs/1", "Job"),
  ])
    assert.deepEqual(await save(current), { result: { kind: "none" }, started: [], changed: [] });
});

void test("on LinkedIn or Indeed, Save this job starts a run as on any other site", async () => {
  const linkedIn = await save(
    tab("https://www.linkedin.com/jobs/view/987654", "  Staff Engineer - Orchard Lane  "),
  );
  assert.deepEqual(linkedIn, {
    result: { kind: "started", application: "12" },
    started: [
      {
        link: "https://www.linkedin.com/jobs/view/987654",
        title: "Staff Engineer - Orchard Lane",
        search: null,
      },
    ],
    changed: [12],
  });
  const indeed = await save(tab("https://uk.indeed.com/viewjob?jk=1a2b3c", "Support Engineer"));
  assert.deepEqual(indeed.result, { kind: "started", application: "12" });
  assert.deepEqual(indeed.started, [
    { link: "https://uk.indeed.com/viewjob?jk=1a2b3c", title: "Support Engineer", search: null },
  ]);
});

void test("a blank tab title becomes null and a long title is capped at 200 characters", async () => {
  const address = "https://orchard-lane.example/careers/support";
  const blank = await save(tab(address, "   "));
  assert.deepEqual(blank.started, [{ link: address, title: null, search: null }]);
  const long = await save(tab(address, "A".repeat(250)));
  assert.deepEqual(long.started, [{ link: address, title: "A".repeat(200), search: null }]);
});

void test("a job saved from an application's page starts beside it, in its browser profile", async () => {
  const saved = await save(tab("https://orchard-lane.example/jobs/2", "Editor"), null, 7);
  assert.deepEqual(saved.started, [
    { link: "https://orchard-lane.example/jobs/2", title: "Editor", search: null, from: 7 },
  ]);
});

void test("a job saved inside a job search starts in it", async () => {
  const saved = await save(tab("https://orchard-lane.example/jobs/1", "Support"), 4);
  assert.deepEqual(saved.started, [
    { link: "https://orchard-lane.example/jobs/1", title: "Support", search: 4 },
  ]);
});

void test("a queued save keeps the page and application shown before the agent check", async () => {
  const saving = oneAtATime();
  const gate = Promise.withResolvers<void>();
  const busy = saving.inTurn(() => gate.promise);
  const checked = Promise.withResolvers<void>();
  let current = tab("https://jobs.example.com/one", "First");
  let open = 7;
  const started: unknown[] = [];
  const saved = saveTabJob(
    {
      saving,
      currentTab: () => current,
      openJob: () => open,
      start: async (link, options) => {
        started.push([link, options.roleTitle, options.from]);
        return { kind: "started", application: 12 };
      },
      changed: () => undefined,
    },
    null,
    async () => {
      await checked.promise;
      return undefined;
    },
  );
  current = tab("https://jobs.example.com/two", "Second");
  open = 8;
  gate.resolve();
  await busy;
  assert.deepEqual(started, []);
  checked.resolve();
  await saved;
  assert.deepEqual(started, [["https://jobs.example.com/one", "First", 7]]);
});

void test("a job saved from a page that names the fallback agent starts with it", async () => {
  const chosen = {
    account: null,
    model: null,
    effort: null,
    serviceTier: null,
    cliModel: "claude/opus",
  };
  const asked: StartsAs[] = [];
  const services = {
    saving: oneAtATime(),
    currentTab: () => tab("https://orchard-lane.example/jobs/1", "Support Engineer"),
    openJob: () => undefined,
    start: async (_link: string, as: StartsAs) => {
      asked.push(as);
      return { kind: "started" as const, application: 12 };
    },
    changed: () => undefined,
  };
  await saveTabJob(services, null, async () => chosen);
  assert.deepEqual(asked[0]?.chosen, chosen);
});
