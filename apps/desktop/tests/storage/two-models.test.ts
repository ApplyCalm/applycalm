// "Tailor with two models" as the page asks for it (docs/T3_FEATURES.md, row 36): the press that
// starts both, and the two versions the person then compares. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { type AgentChoice, agentChoiceOf } from "@applycalm/core/agent-choices";
import { addApplication, listApplications, recordJob } from "@applycalm/core/applications";
import { bringBack } from "@applycalm/core/bring-back";
import { dueTurn, proposeCv } from "@applycalm/core/fit";
import type { KeptPatch } from "@applycalm/core/run-events";
import { addRunEvent, endRun, startRun } from "@applycalm/core/runs";
import { keepTailoring } from "@applycalm/core/tailor";
import { twoModelsFor } from "@applycalm/core/two-models";
import { Schema } from "effect";
import { createInstance } from "i18next";
import en from "../../locales/en/app.json" with { type: "json" };
import { familyView } from "../../src/main/family-view.ts";
import { runAgent } from "../../src/main/run-agent.ts";
import { cvPair, tailorTwo } from "../../src/main/two-models.ts";
import { openWorkspace } from "../../src/main/workspace.ts";
import { FamilySchema } from "../../src/shared/forks.ts";
import type { Agent } from "../../src/shared/job.ts";
import type { Settings } from "../../src/shared/settings.ts";
import { parseCvPair, type TwoModelsAsk } from "../../src/shared/two-models.ts";
import { addSupportCv, confirm, JOB, LINK, ORCHARD } from "./approved-fill.ts";
import { testFolder } from "./folder.ts";

const SETTINGS: Settings = { language: "en", appearance: "light", codexModel: "gpt-made-up" };
const OWN = { account: null, model: null, effort: null, serviceTier: null };
const FIRST: Agent = { ...OWN, model: "gpt-made-up" };
const SECOND: Agent = { ...OWN, cli: "claude", model: "claude/sample", effort: "high" };
const SITE = { address: ORCHARD, board: false };
const holds = (still: boolean) => Object.assign(() => still, { unsent: () => true });
const now = holds(true);

/** An application whose CV card waits by the form its person confirmed, and what the app did. */
async function offered(name: string, full = false) {
  const folder = testFolder(name);
  const workspace = openWorkspace(folder);
  const row = { company: null, roleTitle: null, location: null, sourceUrl: LINK };
  const id = await workspace(addApplication({ ...row, status: "in_progress" }));
  await workspace(recordJob(folder, id, JOB));
  await confirm(workspace, id, ORCHARD);
  const cv = await addSupportCv(workspace);
  const run = await workspace(startRun(id, "codex"));
  const fit = { strengths: [], gaps: [] };
  await workspace(proposeCv(run, { cv, reasons: ["It shows support"], fit }));
  await workspace(endRun(run, "ended"));
  const messages = createInstance();
  await messages.init({ resources: { en: { app: en } }, lng: "en", defaultNS: "app" });
  const told: number[] = [];
  const started: number[] = [];
  const working = new Set<number>();
  const line = { full: () => full };
  const services = {
    workspace,
    settings: () => SETTINGS,
    agentOf: (picked: AgentChoice | undefined) => runAgent(folder, SETTINGS, picked),
    piLevels: () => undefined,
    cliListed: (model: string) => model === "claude/sample",
    cliLevels: () => ["low", "high"],
    directModels: {},
    changed: (one: number) => void told.push(one),
    copies: workspace,
    files: { folder, messages },
    runs: {
      goingOn: () => false,
      working: (one: number) => working.has(one),
      stillCurrent: () => now,
      line,
    },
  };
  const ask: TwoModelsAsk = {
    application: String(id),
    cv: String(cv),
    language: "en",
    site: SITE,
    first: FIRST,
    second: SECOND,
  };
  const press = (change: Partial<TwoModelsAsk> = {}, current = now) =>
    tailorTwo(services, { ...ask, ...change }, current, (one) => void started.push(one));
  const others = async () => (await workspace(listApplications)).filter((one) => one.id !== id);
  return { workspace, services, id, told, started, working, press, others };
}

/** The turn in which `model` proposes the summary `text` for `application`. */
async function tailors(
  { workspace }: Pick<Awaited<ReturnType<typeof offered>>, "workspace">,
  application: number,
  model: string,
  text: string,
) {
  const patches: KeptPatch[] = [{ kind: "replace_summary", text, cites: [1] }];
  const run = await workspace(startRun(application, "codex"));
  await workspace(addRunEvent(run, { kind: "agentUsed", ...OWN, accountName: null, model }));
  await workspace(keepTailoring(run, patches));
  await workspace(endRun(run, "ended"));
}

const made = async (at: Awaited<ReturnType<typeof offered>>) => {
  const [fork] = await at.others();
  assert.ok(fork);
  return fork.id;
};

void test("the press starts both, each with its model, and the page reads both again", async () => {
  const at = await offered("two-models-start");
  assert.deepEqual(await at.workspace(twoModelsFor(at.id)), { site: SITE });
  assert.equal(await at.press(), "started");
  const fork = await made(at);
  assert.deepEqual(at.started, [at.id, fork]);
  assert.deepEqual(at.told, [at.id, fork]);
  assert.deepEqual(await at.workspace(agentChoiceOf(at.id)), FIRST);
  const second = { ...OWN, cliModel: "claude/sample", effort: "high" };
  assert.deepEqual(await at.workspace(agentChoiceOf(fork)), second);
  assert.equal(await at.workspace(twoModelsFor(at.id)), undefined);
});

void test("while another application works, both wait in the line with the first one in front", async () => {
  const at = await offered("two-models-line", true);
  await at.press();
  assert.deepEqual(at.started, [await made(at), at.id]);
});

void test("the turn that proposed the CV goes on by itself, so the press starts the other alone", async () => {
  const at = await offered("two-models-working");
  at.working.add(at.id);
  await at.press();
  assert.deepEqual(at.started, [await made(at)]);
});

void test("nothing starts when the site, the model or the application is not as the person read", async () => {
  const at = await offered("two-models-changed");
  const beside = { ...SITE, address: new URL("/another-form", ORCHARD).href };
  assert.equal(await at.press({ site: beside }), "changed");
  assert.equal(await at.press({ second: { ...SECOND, model: "claude/gone" } }), "changed");
  assert.equal(await at.press({}, holds(false)), "changed");
  assert.deepEqual(await at.others(), []);
  assert.deepEqual(at.started, []);
  assert.equal(await at.workspace(dueTurn(at.id)), "none");
  assert.equal(await at.press(), "started");
  // A second press, sent before the page read the application again.
  assert.equal(await at.press(), "changed");
  assert.equal((await at.others()).length, 1);
});

void test("each of the two says how the other stands, and both show the same two versions", async () => {
  const at = await offered("two-models-pair");
  await at.press();
  const fork = await made(at);
  const working = new Set<number>();
  const compare = async (id: number) => {
    const view = await at.workspace(familyView(id, (one) => working.has(one)));
    return Schema.decodeUnknownSync(FamilySchema)(view).compare;
  };
  assert.equal(await compare(at.id), undefined);
  assert.equal(await cvPair(at.services, at.id), null);
  await tailors(at, at.id, "gpt-made-up", "Answers growers by post.");
  assert.deepEqual(await compare(at.id), { with: String(fork), state: "waiting" });
  working.add(fork);
  assert.deepEqual(await compare(at.id), { with: String(fork), state: "making" });
  assert.equal(await compare(fork), undefined);
  working.clear();
  await tailors(at, fork, "sample", "Answers growers by phone.");
  assert.deepEqual(await compare(at.id), { with: String(fork), state: "ready" });
  assert.deepEqual(await compare(fork), { with: String(at.id), state: "ready" });
  const pair = parseCvPair(await cvPair(at.services, fork));
  assert.deepEqual(parseCvPair(await cvPair(at.services, at.id)), pair);
  assert.deepEqual(
    [pair?.first, pair?.fork].map((one) => [one?.id, one?.name, one?.agent?.model]),
    [
      [String(at.id), JOB.role, "gpt-made-up"],
      [String(fork), `${JOB.role} (2)`, "sample"],
    ],
  );
  assert.equal(pair?.refused, undefined);
  const lines = pair?.fork.card.sections.flatMap((section) => section.lines) ?? [];
  assert.ok(lines.some((line) => line.text === "Answers growers by phone." && line.change));
  await at.workspace(bringBack(fork));
  assert.equal(await compare(at.id), undefined);
  assert.equal(await cvPair(at.services, at.id), null);
});
