// The calls a run keeps for the detailed activity view: what the agent did and what came of it,
// by name alone, whatever the call held.
import assert from "node:assert/strict";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { askSite, endRun, proposeRoute, runsOf, startRun } from "@applycalm/core/runs";
import type { BrowserRun } from "@applycalm/harness-bridge/tools/browser";
import { actUnheard, browserCalls, sitesLinked, toolCalls } from "../../src/main/job-calls.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { testFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const link = "https://orchard-lane.example/jobs/1";
const TYPED = "Seven red kites over Lisbon";

async function setup() {
  const workspace = openWorkspace(testFolder("job-calls"));
  const application = await workspace(
    addApplication({
      company: null,
      roleTitle: null,
      location: null,
      sourceUrl: link,
      status: "in_progress",
    }),
  );
  const run = await workspace(startRun(application, "codex"));
  const changed: number[] = [];
  const kept = { workspace, changed: (id: number) => void changed.push(id) };
  const calls = async () => {
    const [found] = await workspace(runsOf(application));
    return (found?.events ?? []).flatMap((event) =>
      event.kind === "call" ? [[event.did, event.came]] : [],
    );
  };
  return { workspace, application, run, kept, changed, calls };
}

const unused = () => assert.fail("This test makes no such call");
const browser = (part: Partial<BrowserRun>): BrowserRun => ({
  handsOver: false,
  snapshot: unused,
  navigate: unused,
  act: unused,
  ...part,
});

const ACTS = [
  [{ kind: "type", ref: "e1", text: TYPED }, { acted: true }, ["type", "done"]],
  [
    { kind: "select", ref: "e2", option: TYPED },
    { refused: "no_such_option" },
    ["choose", "noOption"],
  ],
  [
    { kind: "type", ref: "e2", text: TYPED },
    { refused: "not_on_slider", least: 0, most: 40, step: 1 },
    ["type", "notThere"],
  ],
  // The list may well hold the choice, so the feed does not say that it has none.
  [
    { kind: "select", ref: "e2", option: TYPED },
    { refused: "only_suggests" },
    ["choose", "notThere"],
  ],
  [{ kind: "check", ref: "e3", checked: true }, { acted: true }, ["tick", "done"]],
  [
    { kind: "check", ref: "e3", checked: false },
    { refused: "field_changed" },
    ["untick", "notHeld"],
  ],
  [
    { kind: "type", ref: "e4", text: TYPED },
    { refused: "sensitive_field" },
    ["type", "personsField"],
  ],
  [{ kind: "type", ref: "e4", text: TYPED }, { refused: "bank_number" }, ["type", "personsField"]],
  [{ kind: "type", ref: "e4", text: TYPED }, { refused: "needs_meaning" }, ["type", "notThere"]],
  [
    { kind: "click", ref: "e5" },
    { handoff: "button_needs_human" },
    ["pressButton", "personsButton"],
  ],
  [
    { kind: "select", ref: "e6", option: TYPED },
    { handoff: "button_needs_human", pagePosted: true },
    ["choose", "pageSends"],
  ],
  // ApplyCalm pressed the heading of a closed part, so the feed does not say that it can't.
  [{ kind: "click", ref: "e5" }, { refused: "part_not_opened" }, ["pressButton", "failed"]],
  // The page tried to send its form and does not say that it took the answer, so it was not chosen.
  [
    { kind: "select", ref: "e7", option: TYPED },
    { handoff: "button_needs_human", pagePosted: true, kept: false },
    ["choose", "sendsNotHeld"],
  ],
  [{ kind: "click", ref: "e8" }, { refused: "not_allowed" }, ["pressButton", "notAllowed"]],
  [{ kind: "click", ref: "e8" }, { refused: "looked_at_others" }, ["pressButton", "afterLook"]],
  [
    { kind: "type", ref: "e9", text: TYPED },
    { refused: "changed_since_yes" },
    ["type", "readAgain"],
  ],
  [{ kind: "scroll", direction: "down" }, { failed: TYPED }, ["scroll", "failed"]],
] as const;

void test("a browser call answers the agent as before, and the run keeps what it did and what came of it, not what it held", async () => {
  const { workspace, application, run, kept, changed, calls } = await setup();
  for (const [act, result] of ACTS) {
    const base = browser({ act: async () => result });
    assert.equal(await browserCalls(kept, { application, run, cwd: "" }, base).act(act), result);
  }
  assert.deepEqual(
    await calls(),
    ACTS.map(([, , expected]) => expected),
  );
  assert.deepEqual(
    changed,
    ACTS.map(() => application),
  );
  assert.doesNotMatch(JSON.stringify(await workspace(runsOf(application))), /kites/);
});

void test("a trace of a browser call starts before the call does", async (t) => {
  const { application, run, kept } = await setup();
  const order: string[] = [];
  t.mock.method(performance, "now", () => {
    order.push("clock");
    return 0;
  });
  const act = async () => {
    order.push("act");
    return { acted: true } as const;
  };
  const made = browserCalls(kept, { application, run, cwd: "" }, browser({ act }));
  await made.act({ kind: "click", ref: "e1" });
  assert.deepEqual(order.slice(0, 2), ["clock", "act"]);
});

void test("a read and a move are kept with why they did not happen", async () => {
  const { application, run, kept, calls } = await setup();
  const base = browser({
    snapshot: async () => ({ refused: "page_changed" }),
    navigate: async ({ kind }) => ({
      refused: kind === "job-link" ? "not_public" : "managed_site",
    }),
  });
  const made = browserCalls(kept, { application, run, cwd: "" }, base);
  await made.snapshot();
  await made.navigate({ kind: "confirmed-form" });
  await made.navigate({ kind: "job-link" });
  assert.deepEqual(await calls(), [
    ["readPage", "readAgain"],
    ["openPage", "managedSite"],
    ["openPage", "notPublic"],
  ]);
});

void test("a call that still waits for the person's yes is not kept, and the last call of the step is", async () => {
  const { application, run, kept, calls } = await setup();
  const act = { kind: "type", ref: "e1", text: TYPED } as const;
  for (const refused of ["waits_for_yes", "waits_for_yes", "no_yes_came"] as const)
    await browserCalls(
      kept,
      { application, run, cwd: "" },
      browser({ act: async () => ({ refused }) }),
    ).act(act);
  assert.deepEqual(await calls(), [["type", "notAllowed"]]);
});

void test("an act that ran after its call left is kept as it ran, and not again when the agent asks after it", async () => {
  const { application, run, kept, calls } = await setup();
  const act = { kind: "click", ref: "e1" } as const;
  const result = { acted: true } as const;
  await actUnheard(kept, { application, run, cwd: "" })(act, result);
  assert.deepEqual(await calls(), [["pressButton", "done"]]);
  const heard = browserCalls(
    kept,
    { application, run, cwd: "" },
    browser({ act: async () => result }),
  );
  assert.equal(await heard.act(act), result);
  assert.deepEqual(await calls(), [["pressButton", "done"]]);
});

void test("a browser call that breaks is kept as failed, and the agent still hears its error", async () => {
  const { application, run, kept, calls } = await setup();
  const base = browser({ snapshot: () => Promise.reject(new Error("The page broke.")) });
  await assert.rejects(
    browserCalls(kept, { application, run, cwd: "" }, base).snapshot(),
    /The page broke/,
  );
  assert.deepEqual(await calls(), [["readPage", "failed"]]);
});

void test("another tool's call is kept once, and the browser's own is left to its result", async () => {
  const { application, run, kept, calls, changed } = await setup();
  const heard = toolCalls(kept, { application, run, cwd: "" });
  await heard("ac_profile_get", true);
  await heard("ac_resume_propose", false);
  await heard("ac_browser_act", true);
  await heard("a_tool_of_another_server", true);
  assert.deepEqual(await calls(), [
    ["readProfile", "done"],
    ["suggestCv", "failed"],
  ]);
  assert.deepEqual(changed, [application, application], "one change for each call the run keeps");
});

void test("a call that ends after its run did leaves the run as it ended", async () => {
  const { workspace, application, run, kept, calls } = await setup();
  await workspace(endRun(run, "ended"));
  await toolCalls(kept, { application, run, cwd: "" })("ac_profile_get", true);
  assert.deepEqual(await calls(), []);
});

void test("a look at another application keeps no call, and the open page hears of it at once", async () => {
  const { application, run, kept, calls, changed } = await setup();
  await toolCalls(kept, { application, run, cwd: "" })("ac_thread_list", true);
  assert.deepEqual(await calls(), []);
  assert.deepEqual(changed, [application]);
});

void test("a site card keeps whether the job's page or a link the agent read led there", async () => {
  for (const [host, named, linked] of [
    ["orchard-lane.example", [], true],
    ["www.orchard-lane.example", [], true],
    ["forms.example", ["forms.example"], true],
    ["orchard-lane-careers.example", ["forms.example"], false],
  ] as const) {
    const { workspace, application, run, kept } = await setup();
    const url = `https://${host}/apply`;
    await workspace(proposeRoute(run, { kind: "employer_site", url, evidence: "Its page." }));
    await workspace(askSite(run, host));
    const cards = async () =>
      (await workspace(runsOf(application)))
        .flatMap(({ events }) => events)
        .flatMap((event) => (event.kind === "site" ? [event.linked] : []));
    const seen: (boolean | undefined)[] = [];
    const heard = sitesLinked(
      { options: kept, readers: { ledHosts: (id) => (id === application ? named : []) } },
      { application, run, link },
      async () => void seen.push(...(await cards())),
    );
    // A call the tool refused asked about nothing.
    await heard("ac_site_confirm", false);
    await heard("ac_site_confirm", true);
    assert.deepEqual(seen, [undefined, linked], "kept before the page hears of the card");
  }
});

// The tools keep a line of their own, so the detailed view has no second row for it.
void test("the open page shows a problem the agent tells of and what it schedules at once, and the run keeps no call for it", async () => {
  for (const tool of ["ac_problem_report", "ac_schedule_task"]) {
    const { application, run, kept, changed, calls } = await setup();
    await toolCalls(kept, { application, run, cwd: "" })(tool, true);
    assert.deepEqual(changed, [application], tool);
    assert.deepEqual(await calls(), [], tool);
  }
});
