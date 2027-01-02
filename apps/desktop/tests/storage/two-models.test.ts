// "Tailor with two models" as the page asks for it (docs/T3_FEATURES.md, row 36): the press that
// starts both, and the two versions the person then compares. Made-up data only.
import assert from "node:assert/strict";
import { test } from "node:test";
import { domainAt } from "@applycalm/browser-engine/guard/domain";
import { agentChoiceOf } from "@applycalm/core/agent-choices";
import { bringBack } from "@applycalm/core/bring-back";
import { dueTurn } from "@applycalm/core/fit";
import { endRun, runsOf, startRun } from "@applycalm/core/runs";
import { moveApplication } from "@applycalm/core/tracking";
import { twoModelsFor } from "@applycalm/core/two-models";
import { Effect, Schema } from "effect";
import { SqlClient } from "effect/sql";
import { cvPair } from "../../src/main/cv-versions.ts";
import { familyView } from "../../src/main/family-view.ts";
import { goOn, type NextTurns } from "../../src/main/job-next.ts";
import { FamilySchema } from "../../src/shared/forks.ts";
import type { Agent } from "../../src/shared/job.ts";
import { parseCvPair } from "../../src/shared/two-models.ts";
import { JOB, LINK, ORCHARD } from "./approved-fill.ts";
import {
  dueCv,
  FIRST,
  holds,
  made,
  offered,
  OWN,
  SECOND,
  SITE,
  tailors,
} from "./two-models-setup.ts";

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
  const at = await offered("two-models-line", { full: true });
  await at.press();
  assert.deepEqual(at.started, [await made(at), at.id]);
});

void test("one that goes by email counts for the website of its job", async () => {
  const at = await offered("two-models-email", { inUse: domainAt(LINK) });
  await at.workspace(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`UPDATE applications SET route = 'email', apply_url = NULL`;
    }),
  );
  assert.equal(await at.press({ site: null }), "started");
  assert.deepEqual(at.started, [await made(at), at.id]);
});

void test("on a website in use both wait too, though a place is free", async () => {
  const at = await offered("two-models-site", { inUse: domainAt(ORCHARD) });
  await at.press();
  assert.deepEqual(at.started, [await made(at), at.id]);
});

void test("the turn that proposed the CV goes on by itself, so the press starts the other alone", async () => {
  const at = await offered("two-models-working");
  at.working.add(at.id);
  await at.press();
  assert.deepEqual(at.started, [await made(at)]);
});

/** Has the turn that proposes the CV end as `state` after the press, and gives the turns that ran. */
async function pressedDuringFit(name: string, state: "ended" | "failed", stopped = false) {
  const at = await dueCv(name);
  const ran: string[] = [];
  const next: NextTurns = {
    workspace: at.workspace,
    folder: at.folder,
    changed: () => undefined,
    playbooks: [],
    appLanguage: () => "en",
    runTurn: async () => {
      ran.push("fit");
      const run = await at.workspace(startRun(at.id, "codex"));
      await at.proposes(run);
      at.working.add(at.id);
      assert.equal(await at.press(), "started");
      const note = stopped ? { kind: "ended" as const, reason: "stopped" as const } : undefined;
      await at.workspace(endRun(run, state, note));
      at.working.delete(at.id);
      return state === "ended" && !stopped;
    },
    runIfIdle: async (scope) => {
      ran.push("keepTailoring" in scope ? "tailor" : "another");
      return true;
    },
  };
  await goOn(next, at.id, LINK);
  // The press itself starts the copy alone, as the turn at work goes on to the first one's.
  assert.deepEqual(at.started, [await made(at)]);
  return { at, ran };
}

for (const state of ["ended", "failed"] as const)
  void test(`pressed while the turn that proposed the CV works, the first one is tailored once that ${state}`, async () => {
    const { ran } = await pressedDuringFit(`two-models-fit-${state}`, state);
    assert.deepEqual(ran, ["fit", "tailor"]);
  });

void test("a turn the person stopped starts none after it, and Try again starts the tailoring", async () => {
  const { at, ran } = await pressedDuringFit("two-models-fit-stopped", "ended", true);
  assert.deepEqual(ran, ["fit"]);
  const last = (await at.workspace(runsOf(at.id))).at(-1)?.events.at(-1);
  assert.equal(last?.kind === "ended" ? last.reason : undefined, "stopped");
  assert.equal(await at.workspace(dueTurn(at.id)), "tailor");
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

/** Presses with the first agent the page showed left as it is, and gives what both then run with. */
async function pressedAsShown(name: string, given: Parameters<typeof offered>[1], first: Agent) {
  const at = await offered(name, given);
  assert.equal(await at.press({ first }), "started");
  const [one, two] = [at.id, await made(at)].map((id) => at.workspace(agentChoiceOf(id)));
  assert.deepEqual(await two, { ...OWN, cliModel: "claude/sample", effort: "high" });
  return one;
}

// Settings' own agent runs until the person picks another, whatever was read of its tool by now.
void test("the agent the application runs with stands as it is, also before its list is read", async () => {
  const cli = { ...OWN, cli: "claude", model: "claude/own", effort: "deep" } as const;
  assert.deepEqual(
    await pressedAsShown(
      "two-models-own-cli",
      { settings: { cliModel: "claude/own", cliEffort: "deep" } },
      cli,
    ),
    { ...OWN, cliModel: "claude/own", effort: "deep" },
  );
  assert.deepEqual(
    await pressedAsShown(
      "two-models-own-direct",
      { settings: { openCode: { source: "direct", model: "openai/own" } } },
      { ...OWN, openCode: true, model: "openai/own" },
    ),
    { ...OWN, openCodeModel: "openai/own" },
  );
  assert.deepEqual(
    await pressedAsShown(
      "two-models-own-pi",
      { settings: { piModel: "openai/own", piEffort: "low" } },
      { ...OWN, pi: true, model: "openai/own", effort: "low" },
    ),
    { ...OWN, piModel: "openai/own", effort: "low" },
  );
});

const signedOut = () => Promise.reject(new Error("signed out"));

void test("a model picked before the app read its list is looked up, and never taken as gone", async () => {
  const model = "openai/gpt-made-up";
  const picks = [
    [
      { ...OWN, pi: true, model, effort: "low" },
      { piModel: model, effort: "low" },
    ],
    [{ ...OWN, openCode: true, model }, { openCodeModel: model }],
    [SECOND, { cliModel: "claude/sample", effort: "high" }],
    [
      { ...OWN, model: "gpt-other", effort: "high" },
      { model: "gpt-other", effort: "high" },
    ],
  ] as const;
  const settings = { piInPicker: true, directInPicker: true } as const;
  for (const [index, [second, keeps]] of picks.entries()) {
    const at = await offered(`two-models-unread-${String(index)}`, { settings });
    assert.equal(await at.press({ second }), "started");
    const kept = await at.workspace(agentChoiceOf(await made(at)));
    assert.deepEqual(kept, { ...OWN, ...keeps });
  }
  const at = await offered("two-models-unread-failed", { lists: signedOut });
  await assert.rejects(at.press(), /signed out/);
  assert.deepEqual([await at.others(), at.started], [[], []]);
});

void test("a model or a level its provider lists no more starts nothing, a Codex one too", async () => {
  const at = await offered("two-models-gone");
  const gone = { ...OWN, model: "gpt-gone" };
  assert.equal(await at.press({ second: gone }), "changed");
  assert.equal(await at.press({ first: gone }), "changed");
  assert.equal(await at.press({ second: { ...SECOND, effort: "max" } }), "changed");
  assert.deepEqual([await at.others(), at.started], [[], []]);
  assert.equal(await at.workspace(agentChoiceOf(at.id)), undefined);
});

for (const status of ["applied", "archived"] as const)
  void test(`an application that became ${status} meanwhile offers and starts nothing`, async () => {
    const at = await offered(`two-models-${status}`);
    await at.workspace(moveApplication(at.id, status));
    assert.equal(await at.workspace(twoModelsFor(at.id)), undefined);
    assert.equal(await at.press(), "changed");
    assert.deepEqual([await at.others(), at.started], [[], []]);
    assert.equal(await at.workspace(agentChoiceOf(at.id)), undefined);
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

const accountOf = (provider: string) => `${provider}-00000000-0000-4000-8000-000000000001`;
const lists = async (_: unknown, account: string | null) =>
  ["claude/work", "openai/work"].map((id) => ({ id, efforts: account === null ? [] : ["high"] }));
const typed = (id: string) => ({ models: [{ id }] });

void test("an added account tailors with the models of that account, and never with another's", async () => {
  const setups = ["claude", "opencode", "pi"].map((one) => ({ id: accountOf(one), name: "Work" }));
  const picks = [
    { ...OWN, account: accountOf("claude"), cli: "claude", model: "claude/work", effort: "high" },
    {
      ...OWN,
      account: accountOf("opencode"),
      openCode: true,
      model: "openai/work",
      effort: "high",
    },
    { ...OWN, account: accountOf("pi"), pi: true, model: "openai/work", effort: "high" },
  ] as const;
  const settings = { setups, piInPicker: true, directInPicker: true } as const;
  for (const [index, second] of picks.entries()) {
    const at = await offered(`two-models-setup-${String(index)}`, { settings, lists });
    // The provider's own account lists no such level.
    assert.equal(await at.press({ second: { ...second, account: null } }), "changed");
    assert.equal(await at.press({ second }), "started");
    const kept = await at.workspace(agentChoiceOf(await made(at)));
    assert.deepEqual([kept?.account, kept?.effort], [second.account, "high"]);
  }
});

void test("a model the person typed tailors too, though no list holds it", async () => {
  const tools = { codex: typed("gpt-mine"), claude: typed("claude/mine") };
  const picks = [
    { ...OWN, model: "gpt-mine" },
    { ...OWN, cli: "claude", model: "claude/mine" },
  ] as const;
  for (const [index, second] of picks.entries()) {
    const at = await offered(`two-models-typed-${String(index)}`, { settings: { tools } });
    assert.equal(await at.press({ second }), "started");
    const kept = await at.workspace(agentChoiceOf(await made(at)));
    assert.equal(kept?.cliModel ?? kept?.model, second.model);
  }
});
