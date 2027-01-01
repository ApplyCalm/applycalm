// The Codex account, model, effort and speed a person picks for one application (T3_FEATURES row 68).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect, Result } from "effect";
import {
  type AgentChoice,
  agentChoiceOf,
  changeAgent,
  chooseAgent,
  keepForFollowers,
} from "../src/agent-choices.ts";
import { addApplication, ApplicationNotFound, type NewApplication } from "../src/applications.ts";
import { startRun } from "../src/runs.ts";
import { storageLayer } from "../src/storage.ts";
import { joinLine } from "../src/waiting-line.ts";
import { inFolder, run } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const job: NewApplication = {
  company: "Orchard Lane",
  roleTitle: "Systems Designer",
  location: "Remote",
  sourceUrl: "https://orchard-lane.example/jobs/7",
  status: "in_progress",
};

const WORK = { account: "codex-work", model: "gpt-made-up", effort: "high", serviceTier: "fast" };
/** The agent an application with no pick follows, as Settings names it. */
const settings = (stored: AgentChoice | undefined): AgentChoice => stored ?? WORK;

void test("an application with no pick follows Settings, and a pick is kept whole until the next", () =>
  inFolder(async (folder) => {
    const seen = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const id = yield* addApplication(job);
        const other = yield* addApplication({
          ...job,
          sourceUrl: "https://orchard-lane.example/8",
        });
        const before = yield* agentChoiceOf(id);
        yield* chooseAgent(id, WORK);
        const picked = yield* agentChoiceOf(id);
        const own = { account: null, model: null, effort: null, serviceTier: null };
        yield* chooseAgent(id, own);
        return {
          before,
          picked,
          again: yield* agentChoiceOf(id),
          other: yield* agentChoiceOf(other),
        };
      }),
    );
    assert.equal(seen.before, undefined);
    assert.deepEqual({ ...seen.picked }, WORK);
    // A null account is the person's own Codex, which differs from following Settings.
    assert.deepEqual(
      { ...seen.again },
      { account: null, model: null, effort: null, serviceTier: null },
    );
    assert.equal(seen.other, undefined);
  }));

void test("two changes made at once both hold, on the pick before them or on Settings' agent", () =>
  inFolder(async (folder) => {
    const own = { ...WORK, account: null, serviceTier: null };
    for (const pick of [undefined, own]) {
      const seen = await run(
        storageLayer(folder),
        Effect.gen(function* () {
          const id = yield* addApplication(job);
          if (pick) yield* chooseAgent(id, pick);
          yield* Effect.all(
            [
              changeAgent(id, { model: "gpt-other" }, settings),
              changeAgent(id, { effort: "low" }, settings),
            ],
            { concurrency: "unbounded" },
          );
          return yield* agentChoiceOf(id);
        }),
      );
      assert.deepEqual({ ...seen }, { ...(pick ?? WORK), model: "gpt-other", effort: "low" });
    }
  }));

void test("a pick for an application that is not there is refused", () =>
  inFolder(async (folder) => {
    const ended = await run(storageLayer(folder), Effect.result(chooseAgent(41, WORK)));
    assert.ok(
      Result.isFailure(ended) && ended.failure instanceof ApplicationNotFound,
      String(ended),
    );
  }));

void test("a Pi model or a tool's model stays with its application until replaced", () =>
  inFolder(async (folder) => {
    const layer = storageLayer(folder);
    const id = await run(layer, addApplication(job));
    const own = { account: null, model: null, effort: null, serviceTier: null };
    for (const pick of [
      { ...own, openCodeModel: "openai/sample" },
      { ...own, piModel: "openai/sample" },
      { ...own, cliModel: "claude/sample" },
      WORK,
    ]) {
      await run(layer, chooseAgent(id, pick));
      assert.deepEqual(await run(layer, agentChoiceOf(id)), pick);
    }
  }));

void test("a place in the line keeps the agent the job was sent to, and not the one followed since", () =>
  inFolder(async (folder) => {
    const own = { account: null, model: null, effort: null, serviceTier: null };
    const sentTo = { ...own, effort: "high", cliModel: "claude/opus" };
    const seen = await run(
      storageLayer(folder),
      Effect.gen(function* () {
        const [older, picked] = yield* Effect.all([addApplication(job), addApplication(job)]);
        // An older build kept the agent in the line alone.
        yield* joinLine(older, { chosen: sentTo });
        yield* joinLine(picked, { chosen: sentTo });
        yield* chooseAgent(picked, own);
        yield* keepForFollowers(WORK);
        return yield* Effect.all([older, picked].map(agentChoiceOf));
      }),
    );
    assert.deepEqual(seen, [sentTo, own]);
  }));

void test("each application the agent worked on keeps the agent it followed, and no other does", () =>
  inFolder(async (folder) => {
    const layer = storageLayer(folder);
    const own = { account: null, model: null, effort: null, serviceTier: null };
    const seen = await run(
      layer,
      Effect.gen(function* () {
        const [ran, waits, picked, untouched] = yield* Effect.all([
          addApplication(job),
          addApplication(job),
          addApplication(job),
          addApplication(job),
        ]);
        yield* startRun(ran, "codex");
        yield* joinLine(waits, {});
        yield* startRun(picked, "codex");
        yield* chooseAgent(picked, own);
        yield* keepForFollowers(WORK);
        // A second change of the default finds them with an agent of their own.
        yield* keepForFollowers(own);
        return yield* Effect.all([ran, waits, picked, untouched].map(agentChoiceOf));
      }),
    );
    assert.deepEqual(seen, [WORK, WORK, own, undefined]);
  }));
