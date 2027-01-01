// A problem the agent met with ApplyCalm's own tools, as the feed keeps it (ARCHITECTURE §3.6).
import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import { addApplication } from "../src/applications.ts";
import { noteProblem, ProblemKnown, PROBLEMS_PER_TURN, ProblemsFull } from "../src/note-problem.ts";
import { endRun, RunEnded, runsOf, startRun } from "../src/runs.ts";
import { atTime, failure, inStore, iso, NOW } from "./filling.ts";
import { inFolder } from "./folder.ts";

// Made-up data only (AGENTS.md, rule 8).
const JOB = {
  company: "Kestrel Maps",
  roleTitle: "Map designer",
  location: null,
  sourceUrl: null,
  status: "in_progress" as const,
};
const FAILED = { tool: "ac_browser_act", problem: "failed" } as const;

void test("a problem is kept with its time, once for its application, and another application keeps its own", () =>
  inFolder(async (folder) => {
    const begun = Effect.gen(function* () {
      const [one, two] = [yield* addApplication(JOB), yield* addApplication(JOB)];
      return { one, two, run: yield* startRun(one, "codex") };
    });
    const { one, two, run } = await inStore(folder, begun);
    assert.equal(await atTime(folder, NOW, noteProblem(run, FAILED)), one);
    const [first] = await inStore(folder, runsOf(one));
    assert.deepEqual(first?.events, [{ kind: "toolProblem", ...FAILED, at: iso(NOW) }]);
    await inStore(folder, endRun(run, "ended"));
    const later = await inStore(folder, startRun(one, "codex"));
    assert.ok((await failure(folder, noteProblem(later, FAILED))) instanceof ProblemKnown);
    const other = await inStore(folder, startRun(two, "codex"));
    assert.equal(await inStore(folder, noteProblem(other, FAILED)), two);
  }));

void test("a turn keeps three problems at most, and one that ended keeps none", () =>
  inFolder((folder) =>
    inStore(
      folder,
      Effect.gen(function* () {
        const application = yield* addApplication(JOB);
        const run = yield* startRun(application, "codex");
        for (const problem of ["failed", "wrong_answer", "cannot"] as const)
          yield* noteProblem(run, { tool: "ac_handoff", problem });
        const more = { tool: "ac_handoff", problem: "unclear" } as const;
        assert.equal(PROBLEMS_PER_TURN, 3);
        assert.ok((yield* Effect.flip(noteProblem(run, more))) instanceof ProblemsFull);
        yield* endRun(run, "ended");
        assert.ok((yield* Effect.flip(noteProblem(run, more))) instanceof RunEnded);
        const [turn] = yield* runsOf(application);
        const kept = turn?.events.filter((event) => event.kind === "toolProblem");
        assert.deepEqual(
          kept?.map(({ problem }) => problem),
          ["failed", "wrong_answer", "cannot"],
        );
      }),
    ),
  ));
