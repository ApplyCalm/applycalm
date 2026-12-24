// The command line tool on a real workspace, with a stand-in for its terminal, its clock and the
// app it hands things to. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { deleteApplication } from "@applycalm/core/delete";
import { handOff } from "@applycalm/core/fill";
import { leaveLine } from "@applycalm/core/leave-line";
import { keepMessage } from "@applycalm/core/messages";
import { keepPostingAnswer } from "@applycalm/core/postings";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { changeStatus, endRun, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { joinLine } from "@applycalm/core/waiting-line";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { type Outside, runCommand } from "../../../src/main/command/run.ts";
import { type Handover, readMessage } from "../../../src/main/command/words.ts";
import { readJobLink } from "../../../src/shared/job-link.ts";
import { MESSAGE_MAX } from "../../../src/shared/job.ts";
import { testFolder } from "../folder.ts";

const folder = testFolder("command-run");
const LINK = "https://jobs.orchard-lane.example/12";
const soon = { timeout: 20_000 };
/** Longer than any command of these tests has to wait, by the stand-in clock. */
const TOO_LONG_MS = 120_000;

/** A data folder of its own, and what a command did beside reading it. */
class Desk implements Outside {
  readonly data: string;
  readonly systemLanguages = ["en-GB"];
  printed = "";
  said = "";
  readonly opened: string[] = [];
  readonly handed: Handover[] = [];
  /** What the open app does with a message. Undefined while none is open. */
  app: ((message: Handover) => void) | undefined;
  /** What happens in the app at each pause of a command that waits. */
  meanwhile: (() => Promise<unknown>)[] = [];
  given = "";
  #time = Date.now();
  readonly #from = this.#time;

  constructor(name: string) {
    this.data = join(folder, name);
    mkdirSync(join(this.data, "workspace"), { recursive: true });
  }

  /** Runs `work` on the workspace, as the app would. */
  readonly store = <A, E>(work: Effect.Effect<A, E, SqlClient.SqlClient>): Promise<A> =>
    Effect.runPromise(work.pipe(Effect.provide(storageLayer(join(this.data, "workspace")))));

  readonly run = async (...words: readonly string[]) => {
    this.printed = "";
    this.said = "";
    return runCommand(words, this);
  };
  readonly print = async (text: string) => {
    this.printed += text;
  };
  readonly say = async (text: string) => {
    this.said += text;
  };
  readonly input = async () => ({ text: this.given });
  readonly open = async (link: string) => {
    this.opened.push(link);
  };
  readonly handOver = (message: Handover) => {
    this.handed.push(message);
    this.app?.(message);
    return this.app !== undefined;
  };
  readonly now = () => this.#time;
  readonly pause = async (ms: number) => {
    this.#time += ms;
    if (this.#time - this.#from > TOO_LONG_MS) throw new Error("The command waits without end.");
    await this.meanwhile.shift()?.();
  };
}

const adding = (roleTitle: string, sourceUrl = LINK) =>
  addApplication({
    company: "Orchard Lane",
    roleTitle,
    location: "Leeds",
    sourceUrl,
    status: "in_progress",
  });

void test("the list and one application read as a person reads them", soon, async () => {
  const desk = new Desk("reads");
  await desk.store(
    Effect.gen(function* () {
      const run = yield* startRun(yield* adding("Baker"), "codex");
      const number = yield* askQuestion(run, { question: "Where?" });
      yield* answerQuestion(1, { number, text: "Leeds", save: false });
      yield* askQuestion(run, { question: "When?" });
      yield* adding("Cook \u001B[31m");
    }),
  );
  assert.equal(await desk.run("list"), 0);
  assert.equal(
    desk.printed,
    `2  Cook [31m, Orchard Lane
   In progress

1  Baker, Orchard Lane
   Needs you
   The agent has a question for you
`,
  );
  assert.equal(await desk.run("show", "1"), 0);
  assert.match(desk.printed, /^1 {2}Baker, Orchard Lane\n {3}Needs you\n/);
  assert.match(
    desk.printed,
    /\n {3}Location: Leeds\n {3}Link: https:\/\/jobs\.orchard-lane\.example/,
  );
  assert.doesNotMatch(desk.printed, / $/m);
  assert.equal(desk.said, "");
});

void test("a program reads the version and the applications", soon, async () => {
  const desk = new Desk("json");
  await desk.store(adding("Baker"));
  const Listed = Schema.Struct({
    version: Schema.Literal(1),
    applications: Schema.Tuple([Schema.Struct({ number: Schema.Literal(1) })]),
  });
  const Shown = Schema.Struct({
    version: Schema.Literal(1),
    application: Schema.Struct({ number: Schema.Literal(1), stage: Schema.Literal("idle") }),
  });
  const strict = { onExcessProperty: "ignore" } as const;
  assert.equal(await desk.run("list", "--json"), 0);
  Schema.decodeUnknownSync(Schema.fromJsonString(Listed), strict)(desk.printed);
  assert.equal(await desk.run("show", "1", "--json"), 0);
  Schema.decodeUnknownSync(Schema.fromJsonString(Shown), strict)(desk.printed);
});

void test("the tool speaks the language of the app", soon, async () => {
  const desk = new Desk("arabic");
  await desk.store(adding("Baker"));
  const file = join(desk.data, "settings.json");
  // The app moves a damaged file away as it opens. The tool changes nothing.
  writeFileSync(file, "{");
  assert.equal(await desk.run("list"), 0);
  assert.match(desk.printed, /In progress/);
  assert.equal(readFileSync(file, "utf8"), "{");
  writeFileSync(file, JSON.stringify({ language: "ar", appearance: "system" }));
  assert.equal(await desk.run("list"), 0);
  assert.match(desk.printed, /قيد التنفيذ/);
  assert.equal(await desk.run("help"), 0);
  assert.match(desk.printed, /^applycalm-cli show NUMBER \[--json\]$/m);
  assert.match(desk.printed, /^ {4}يعرض طلبًا واحدًا/m);
});

void test("the help names every command and every exit code", soon, async () => {
  const desk = new Desk("help");
  assert.equal(await desk.run(), 0);
  const commands = desk.printed.match(/^applycalm-cli \w+/gm);
  assert.deepEqual(
    commands,
    ["list", "show", "start", "start", "send", "send"].map((name) => `applycalm-cli ${name}`),
  );
  assert.deepEqual(desk.printed.match(/^\d(?= )/gm), ["0", "1", "2", "3", "4"]);
  const help = desk.printed;
  assert.equal(await desk.run("submit", "1"), 4);
  assert.equal(desk.printed, "");
  assert.ok(desk.said.endsWith(help));
});

void test("what cannot be read is refused in plain words", soon, async () => {
  const desk = new Desk("refused");
  assert.equal(await desk.run("list"), 4);
  assert.match(desk.said, /no applications on this computer yet/);
  await desk.store(Effect.void);
  assert.equal(await desk.run("list"), 0);
  assert.equal(desk.printed, "You have no applications yet.\n");
  assert.equal(await desk.run("show", "7"), 4);
  assert.equal(desk.said, "No application has the number 7.\n");
  const file = join(desk.data, "workspace", "applycalm.db");
  writeFileSync(
    file,
    "this is no database, and it is longer than the header of one would be".repeat(9),
  );
  const before = readFileSync(file, "utf8");
  assert.equal(await desk.run("list"), 4);
  assert.match(desk.said, /^This did not work\. The reason:\n.+\n$/);
  assert.equal(readFileSync(file, "utf8"), before);
});

void test("start hands the app a job link and nothing else", soon, async () => {
  const desk = new Desk("start");
  assert.equal(await desk.run("start", `  ${LINK}?a=1&b=2 `), 0);
  const [link = ""] = desk.opened;
  assert.deepEqual(readJobLink(link), { kind: "address", address: `${LINK}?a=1&b=2` });
  assert.match(desk.said, /Press Send there/);
  for (const wrong of [
    "Orchard Lane, baker",
    "file:///etc/hosts",
    "https://a:b@jobs.example/1",
    "",
  ])
    assert.equal(await desk.run("start", wrong), 4, wrong);
  assert.match(desk.said, /not a link to a job's page/);
  assert.equal(desk.opened.length, 1);
});

void test(
  "start says what it knows: the app was given the link, and may hold another",
  soon,
  async () => {
    const desk = new Desk("start-says");
    assert.equal(await desk.run("start", LINK), 0);
    assert.equal(
      desk.said,
      "You gave the link to ApplyCalm. Press Send there to start the application. If another link already waits there, it keeps its place and this one is not used.\n",
    );
  },
);

void test("start reads a link from another program, with every character of it", soon, async () => {
  const desk = new Desk("start-input");
  desk.given = `${LINK}?id=1&src=2\r\n`;
  desk.meanwhile = [
    adding("Baker", `${LINK}?id=1&src=2`),
    Effect.flatMap(startRun(1, "codex"), ready),
  ].map((step) => () => desk.store(step));
  assert.equal(await desk.run("start", "-", "--wait"), 0, desk.said);
  assert.deepEqual(desk.opened.map(readJobLink), [
    { kind: "address", address: `${LINK}?id=1&src=2` },
  ]);
  desk.given = "no link";
  assert.equal(await desk.run("start", "-"), 4);
  assert.match(desk.said, /not a link to a job's page/);
  assert.equal(desk.opened.length, 1);
});

void test("start opens no app that cannot read the workspace of a newer one", soon, async () => {
  const desk = new Desk("start-newer");
  await desk.store(adding("Baker"));
  const database = new DatabaseSync(join(desk.data, "workspace", "applycalm.db"));
  database.exec("INSERT INTO effect_sql_migrations (migration_id, name) VALUES (9999, 'later')");
  database.close();
  assert.equal(await desk.run("start", LINK), 4);
  assert.match(desk.said, /A newer version of ApplyCalm saved your applications/);
  assert.deepEqual(desk.opened, []);
});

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
const ready = (run: number) => handOff(run, { reason: "ready_to_submit", message: "" });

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

void test("start --wait goes on in the line, between two turns and past a quit", soon, async () => {
  const cutOff = { kind: "ended", reason: "stopped", cutOff: "agent" } as const;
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
  };
  await Promise.all(
    Object.entries(goesOn).map(async ([name, steps]) => {
      const desk = waitingDesk(`goes-on-${name}`, steps);
      assert.equal(await desk.run("start", LINK, "--wait"), 0, `${name}: ${desk.said}`);
      assert.equal(desk.meanwhile.length, 0, name);
    }),
  );
});

void test("show says that the agent works only while it does or waits its turn", soon, async () => {
  const desk = new Desk("show-works");
  const works = async () => {
    assert.equal(await desk.run("show", "1"), 0);
    return /The agent is working/.test(desk.printed);
  };
  await desk.store(adding("Baker"));
  await desk.store(startRun(1, "codex"));
  assert.equal(await works(), true);
  await desk.store(endRun(1, "ended"));
  assert.equal(await works(), false);
});

void test("send hands the open app a message and waits until it is kept", soon, async () => {
  const desk = new Desk("send");
  await desk.store(adding("Baker"));
  assert.equal(await desk.run("send", "1", "Use the short CV"), 4);
  assert.match(desk.said, /is not open, so the message was not sent/);
  desk.app = (message) => {
    desk.meanwhile = [() => desk.store(keepMessage(Number(message.application), message.text))];
  };
  desk.given = "First line\r\nSecond line\n";
  assert.equal(await desk.run("send", "1", "-"), 0);
  assert.equal(desk.said, "Your message is in application 1.\n");
  const text = "First line\nSecond line";
  assert.deepEqual(desk.handed.at(-1), { command: "send", application: "1", text });
  desk.app = () => {};
  assert.equal(await desk.run("send", "1", "Another one"), 4);
  assert.match(desk.said, /did not say that it kept the message/);
});

void test("send refuses what is no message, before the app hears of it", soon, async () => {
  const desk = new Desk("wrong-text");
  await desk.store(adding("Baker"));
  desk.app = () => {};
  const refused = async (words: string, why: RegExp) => {
    assert.equal(await desk.run("send", "1", words), 4);
    assert.match(desk.said, why);
  };
  await refused("  ", /no words to send/);
  await refused("a".repeat(MESSAGE_MAX + 1), new RegExp(`can have ${MESSAGE_MAX} characters`));
  await refused("a\u0007b", /characters that are not text/);
  assert.equal(await desk.run("send", "4", "Hello"), 4);
  assert.match(desk.said, /No application has the number 4/);
  assert.deepEqual(desk.handed, []);
  assert.ok("kept" in readMessage("1", "a".repeat(MESSAGE_MAX)));
});
