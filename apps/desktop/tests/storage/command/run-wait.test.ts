// How long `start --wait` of the command line tool waits, on a real workspace with a stand-in clock.
// Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import {
  chmod,
  mkdir,
  readdir,
  readFile,
  rename,
  rmdir,
  stat,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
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

for (const phase of ["before", "after"] as const) {
  void test(
    `a second wait for the same link is refused ${phase} the first learns its number`,
    soon,
    async () => {
      const home = `same-link-${phase}`;
      const first = new Desk(home);
      const second = new Desk(home);
      if (phase === "after") second.systemLanguages[0] = "ar";
      second.given = " https://JOBS.orchard-lane.example:443/12\n";
      let code: number | undefined;
      // The application is there before the second read, so either command could pick it up.
      const create = () => first.store(adding("Baker"));
      if (phase === "after") first.meanwhile.push(create);
      first.meanwhile.push(async () => {
        if (phase === "before") await create();
        await first.store(Effect.flatMap(startRun(1, "codex"), ready));
        code = await second.run("start", "-", "--wait");
      });
      assert.equal(await first.run("start", LINK, "--wait"), 0, first.said);
      assert.match(first.said, /Application 1 started/);
      assert.deepEqual([code, second.opened, second.printed], [4, [], ""], second.said);
      const message =
        phase === "before"
          ? /another command is already waiting for this link/i
          : /أمر آخر ينتظر هذا الرابط/;
      assert.match(second.said, message);
      assert.ok(!second.said.includes(LINK));
    },
  );
}

function addReady(desk: Desk, link: string, role = "Baker") {
  return desk.store(
    Effect.gen(function* () {
      const id = yield* adding(role, link);
      yield* ready(yield* startRun(id, "codex"));
    }),
  );
}

void test(
  "a wait leaves other links, data folders and starts without a wait alone",
  soon,
  async () => {
    const first = new Desk("links");
    const other = new Desk("links");
    const plain = new Desk("links");
    const apart = new Desk("different-data");
    const secondLink = `${LINK}?role=2`;
    const codes: number[] = [];
    other.meanwhile = [() => addReady(other, secondLink)];
    apart.meanwhile = [() => addReady(apart, LINK)];
    first.meanwhile = [
      async () => {
        codes.push(await other.run("start", secondLink, "--wait"));
        codes.push(await plain.run("start", LINK));
        codes.push(await apart.run("start", LINK, "--wait"));
        await addReady(first, LINK);
      },
    ];
    assert.equal(await first.run("start", LINK, "--wait"), 0, first.said);
    assert.deepEqual(codes, [0, 0, 0]);
    assert.equal(plain.opened.length, 1);
    assert.match(other.said, /Application 1 started/);
    assert.match(first.said, /Application 2 started/);
    assert.match(apart.said, /Application 1 started/);
  },
);

class FailedOpen extends Desk {
  override readonly open = async () => {
    throw new Error("Could not start the test app");
  };
}

void test(
  "the same link can be waited on after a failed open and after a completed wait",
  soon,
  async () => {
    const fail = new FailedOpen("again");
    assert.equal(await fail.run("start", LINK, "--wait"), 4);
    assert.match(fail.said, /Could not start the test app/);
    const waits = join(fail.data, "command-waits");
    assert.deepEqual(await readdir(waits), ["index"]);
    const first = waitingDesk("again", [startRun(1, "codex"), ready(1)]);
    first.meanwhile.unshift(async () => {
      const files = await readdir(waits);
      assert.equal(files.length, 2);
      for (const name of files) {
        assert.match(name, /^(?:index|[a-f0-9]{64})$/);
        assert.equal((await stat(join(waits, name))).size, 0);
      }
    });
    assert.equal(await first.run("start", LINK, "--wait"), 0, first.said);
    const later = new Desk("again");
    const home = join(later.data, "workspace");
    await later.store(deleteApplication(home, 1, join(later.data, "aside")));
    later.meanwhile = [() => addReady(later, LINK, "Cook")];
    assert.equal(await later.run("start", LINK, "--wait"), 0, later.said);
    assert.match(later.printed, /Cook, Orchard Lane/);
    assert.deepEqual(await readdir(waits), ["index"]);
    assert.equal((await stat(join(waits, "index"))).size, 0);
  },
);

void test("a wait leaves a linked folder outside the data folder alone", soon, async () => {
  const desk = waitingDesk("linked-wait", [startRun(1, "codex"), ready(1)]);
  desk.systemLanguages[0] = "ar";
  const other = join(folder, "other-folder");
  await mkdir(other);
  await chmod(other, 0o750);
  const before = (await stat(other)).mode;
  await symlink(other, join(desk.data, "command-waits"), "junction");
  const code = await desk.run("start", LINK, "--wait");
  assert.deepEqual([code, desk.opened], [4, []]);
  assert.equal((await stat(other)).mode, before);
  assert.deepEqual(await readdir(other), []);
  assert.equal(desk.printed, "");
  assert.match(desk.said, /تعذّر.*command-waits/);
});

void test("a wait leaves the destination alone if its folder becomes a link", soon, async () => {
  const desk = waitingDesk("moved-wait", [startRun(1, "codex"), ready(1)]);
  const other = join(folder, "other-after");
  const waits = join(desk.data, "command-waits");
  await mkdir(other);
  desk.meanwhile.unshift(async () => {
    await rename(waits, join(desk.data, "moved"));
    await symlink(other, waits, "junction");
  });
  assert.equal(await desk.run("start", LINK, "--wait"), 0, desk.said);
  assert.match(desk.said, /could not remove its temporary file/i);
  assert.deepEqual(await readdir(other), []);
});

void test("a wait refuses a link in place of the index", soon, async () => {
  const desk = waitingDesk("linked-index", [startRun(1, "codex"), ready(1)]);
  const other = join(folder, "empty-file");
  const waits = join(desk.data, "command-waits");
  await mkdir(waits);
  await writeFile(other, "");
  await symlink(other, join(waits, "index"));
  assert.equal(await desk.run("start", LINK, "--wait"), 4);
  assert.deepEqual(desk.opened, []);
  assert.match(desk.said, /cannot use.*command-waits/i);
});

for (const text of ["", "other work"]) {
  void test(`cleanup keeps a replacement file of ${text.length} bytes`, soon, async () => {
    const desk = waitingDesk(`replaced-${text.length}`, [startRun(1, "codex"), ready(1)]);
    const waits = join(desk.data, "command-waits");
    let file = "";
    desk.meanwhile.unshift(async () => {
      const name = (await readdir(waits)).find((one) => one !== "index");
      assert.ok(name);
      file = join(waits, name);
      await rename(file, join(waits, "previous"));
      await writeFile(file, text);
    });
    assert.equal(await desk.run("start", LINK, "--wait"), 0, desk.said);
    assert.equal(await readFile(file, "utf8"), text);
    assert.match(desk.said, /could not remove its temporary file/i);
  });
}

// A directory in place of the index prevents cleanup on every system, even with write access.
async function blockCleanup(desk: Desk) {
  const index = join(desk.data, "command-waits", "index");
  await unlink(index);
  await mkdir(index);
}

void test("a cleanup failure leaves the result and exit code intact", soon, async () => {
  const desk = waitingDesk("cleanup", [startRun(1, "codex"), ready(1)]);
  desk.meanwhile.unshift(() => blockCleanup(desk));
  assert.equal(await desk.run("start", LINK, "--wait"), 0, desk.said);
  assert.match(desk.printed, /^1  Baker, Orchard Lane/);
  assert.match(desk.said, /could not remove its temporary file/i);
  assert.ok(!desk.said.includes(LINK));

  await rmdir(join(desk.data, "command-waits", "index"));
  const later = new FailedOpen("cleanup");
  assert.equal(await later.run("start", LINK, "--wait"), 4);
  assert.match(later.said, /Could not start the test app/);
  assert.deepEqual(await readdir(join(desk.data, "command-waits")), ["index"]);
});

void test("a cleanup failure also reports what interrupted the wait", soon, async () => {
  const desk = new Desk("cleanup-error");
  desk.systemLanguages[0] = "ar";
  desk.meanwhile = [
    async () => {
      await blockCleanup(desk);
      throw new Error("The test wait failed");
    },
  ];
  assert.equal(await desk.run("start", LINK, "--wait"), 4);
  assert.match(desk.said, /The test wait failed/);
  assert.match(desk.said, /حذف الملف المؤقت/);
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
