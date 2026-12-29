// How long `start --wait` of the command line tool waits, on a real workspace with a stand-in clock.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { deleteApplication } from "@applycalm/core/delete";
import { handOff } from "@applycalm/core/fill";
import { leaveLine } from "@applycalm/core/leave-line";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { askQuestion } from "@applycalm/core/questions";
import { changeStatus, endRun, startRun } from "@applycalm/core/runs";
import { joinLine } from "@applycalm/core/waiting-line";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { adding, cutOff, Desk, folder, LINK, ready, soon } from "./desk.ts";

void test("start --wait ends with a code for how the application came out", soon, async () => {
  const outcomes = {
    ready: [0, (run: number) => handOff(run, { reason: "ready_to_submit", message: "" })],
    needsYou: [2, (run: number) => askQuestion(run, { question: "When?" })],
    failed: [1, (run: number) => endRun(run, "failed", { kind: "ended", reason: "stopped" })],
    stopped: [3, (run: number) => endRun(run, "ended", { kind: "ended", reason: "byPerson" })],
  } as const;
  const waited = Object.entries(outcomes).map(async ([name, [code, outcome]]) => {
    const desk = new Desk(`wait-${name}`);
    let run = 0;
    desk.meanwhile = [
      // The app opens on a new workspace, the person presses Send, and the agent works.
      () => desk.store(Effect.void),
      () => desk.store(adding("Another", `${LINK}/other`)),
      async () => {
        run = await desk.store(Effect.flatMap(adding("Baker"), (id) => startRun(id, "codex")));
      },
      () => desk.store(Effect.asVoid(outcome(run))),
    ];
    assert.equal(await desk.run("start", LINK, "--wait"), code, name);
    assert.match(desk.said, /Application 2 started\.\n$/);
    assert.equal(desk.meanwhile.length, 0, name);
    return desk.printed.split("\n")[0];
  });
  assert.deepEqual(await Promise.all(waited), [
    "2  Baker, Orchard Lane",
    "2  Baker, Orchard Lane",
    "2  Baker, Orchard Lane",
    "The work on this application was stopped",
  ]);
});

/** A desk whose person starts `LINK`, after which `steps` happen a second apart. */
function waitingDesk(
  name: string,
  steps: readonly Effect.Effect<unknown, unknown, SqlClient.SqlClient>[],
) {
  const desk = new Desk(name);
  desk.meanwhile = [adding("Baker"), ...steps].map((step) => () => desk.store(step));
  return desk;
}
/** Seconds in which nothing happens. */
const quiet = (seconds: number) => Array.from({ length: seconds }, () => Effect.void);

void test("start --wait ends when nothing more happens by itself", soon, async () => {
  const home = join(folder, "ends-deleted");
  const deleting = deleteApplication(join(home, "workspace"), 1, join(home, "aside"));
  const ends = {
    "out-of-line": [
      2,
      [
        joinLine(1, {}),
        ...quiet(20),
        Effect.andThen(leaveLine(1), changeStatus(1, "needs_you", ["in_progress"])),
      ],
    ],
    "nothing-more": [2, [startRun(1, "codex"), endRun(1, "ended")]],
    closed: [3, [keepPostingAnswer(1, "closed")]],
    deleted: [3, [startRun(1, "codex"), deleting]],
  } as const;
  const waited = Object.entries(ends).map(async ([name, [code, steps]]) => {
    const desk = waitingDesk(`ends-${name}`, steps);
    assert.equal(await desk.run("start", LINK, "--wait"), code, `${name}: ${desk.said}`);
    assert.equal(desk.meanwhile.length, 0, name);
    return desk.printed;
  });
  const more = "   The agent does no more until you go on with it in ApplyCalm\n";
  const stopped = "The work on this application was stopped\n";
  assert.deepEqual(await Promise.all(waited), [
    `1  Baker, Orchard Lane\n   Needs you\n${more}`,
    `1  Baker, Orchard Lane\n   In progress\n${more}`,
    stopped,
    stopped,
  ]);
});

void test("start --wait ends when the app does not take up a turn it closed on", soon, async () => {
  const desk = waitingDesk("never-taken-up", [
    startRun(1, "codex"),
    endRun(1, "failed", cutOff),
    // The app may take a while to start, so it gets longer than the gap between two turns.
    ...quiet(45),
  ]);
  assert.equal(await desk.run("start", LINK, "--wait"), 2, desk.said);
  assert.equal(desk.meanwhile.length, 0);
  assert.match(desk.printed, /The agent does no more until you go on with it in ApplyCalm/);
});

void test(
  "start --wait measures the time that went by, however long each look takes",
  soon,
  async () => {
    const over = [startRun(1, "codex"), endRun(1, "ended")];
    const shut = [startRun(1, "codex"), endRun(1, "failed", cutOff)];
    for (const [name, steps, most] of [
      ["slow-idle", over, 10],
      ["slow-shut", shut, 60],
    ] as const) {
      const desk = waitingDesk(name, steps);
      desk.late = () => 1000;
      assert.equal(await desk.run("start", LINK, "--wait"), 2, desk.said);
      // Each look comes after two seconds, so half as many as seconds are enough.
      assert.equal(desk.pauses, steps.length + 1 + most / 2, name);
    }
  },
);

void test("start --wait takes no change of the computer's clock for time", soon, async () => {
  const steps = [startRun(1, "codex"), endRun(1, "ended"), ...quiet(8), startRun(1, "codex")];
  const desk = waitingDesk("clock-set", [...steps, ready(2)]);
  desk.clock = (pauses) => (pauses === 5 ? 3000 : 0);
  assert.equal(await desk.run("start", LINK, "--wait"), 0, desk.said);
  assert.equal(desk.meanwhile.length, 0);
});

void test("start --wait gives the app its time after the computer slept", soon, async () => {
  const desk = waitingDesk("slept", [
    startRun(1, "codex"),
    endRun(1, "ended"),
    ...quiet(8),
    startRun(1, "codex"),
    ready(2),
  ]);
  // It sleeps for an hour while nothing is at work, and the app starts the next turn after that.
  desk.late = (pauses) => (pauses === 5 ? 3_600_000 : 0);
  assert.equal(await desk.run("start", LINK, "--wait"), 0, desk.said);
  assert.equal(desk.meanwhile.length, 0);
});

void test("start --wait goes on in the line, between two turns and past a quit", soon, async () => {
  const goesOn = {
    line: [joinLine(1, {}), ...quiet(30), startRun(1, "codex"), ready(1)],
    between: [
      startRun(1, "codex"),
      endRun(1, "ended"),
      ...quiet(5),
      startRun(1, "codex"),
      endRun(2, "ended"),
      ...quiet(5),
      startRun(1, "codex"),
      ready(3),
    ],
    quit: [
      startRun(1, "codex"),
      endRun(1, "failed", cutOff),
      ...quiet(30),
      startRun(1, "codex"),
      ready(2),
    ],
    // The app takes up one turn after another, and the first may work for long.
    "quit-of-two": [
      startRun(1, "codex"),
      endRun(1, "failed", cutOff),
      Effect.flatMap(adding("Cook", `${LINK}/other`), (id) => startRun(id, "codex")),
      ...quiet(80),
      endRun(2, "ended"),
      ...quiet(5),
      startRun(1, "codex"),
      ready(3),
    ],
  };
  await Promise.all(
    Object.entries(goesOn).map(async ([name, steps]) => {
      const desk = waitingDesk(`goes-on-${name}`, steps);
      assert.equal(await desk.run("start", LINK, "--wait"), 0, `${name}: ${desk.said}`);
      assert.equal(desk.meanwhile.length, 0, name);
    }),
  );
});
