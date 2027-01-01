// The command line tool on a real workspace, with a stand-in for its terminal, its clock and the
// app it hands things to. Made-up data only (AGENTS.md, rule 8).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { deleteApplication } from "@applycalm/core/delete";
import { keepMessage } from "@applycalm/core/messages";
import { answerQuestion, askQuestion } from "@applycalm/core/questions";
import { endRun, startRun } from "@applycalm/core/runs";
import { joinLine } from "@applycalm/core/waiting-line";
import { Effect, Schema } from "effect";
import { AppNotOpened } from "../../../src/main/command/open-app.ts";
import { readMessage } from "../../../src/main/command/words.ts";
import { readJobLink } from "../../../src/shared/job-link.ts";
import { MESSAGE_MAX } from "../../../src/shared/job.ts";
import { SENT_MAX } from "../../../src/shared/sent-job.ts";
import { adding, cutOff, Desk, LINK, ready, soon } from "./desk.ts";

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

void test(
  "show distinguishes leaving a voluntary field blank from answering it",
  soon,
  async () => {
    const desk = new Desk("voluntary");
    await desk.store(
      Effect.gen(function* () {
        const id = yield* adding("Baker");
        const run = yield* startRun(id, "codex");
        const number = yield* askQuestion(run, { question: "Gender", optionalDemographic: true });
        yield* answerQuestion(id, { number, blank: true });
      }),
    );
    assert.equal(await desk.run("show", "1"), 0);
    assert.match(desk.printed, /You chose to leave this field blank\n {3}Gender/);
    assert.doesNotMatch(desk.printed, /You answered/);
    writeFileSync(
      join(desk.data, "settings.json"),
      JSON.stringify({ language: "ar", appearance: "system" }),
    );
    assert.equal(await desk.run("show", "1"), 0);
    assert.match(desk.printed, /اخترتَ ترك هذا الحقل فارغًا\n/);
    assert.equal(await desk.run("show", "1", "--json"), 0);
    assert.match(desk.printed, /"what":\s*"leftBlank"/);
    assert.doesNotMatch(desk.printed, /Leave blank|"answer":/);
  },
);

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
  assert.match(desk.printed, /^ {4}مع الخيار --wait /m);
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
  assert.match(desk.printed, /^ {4}With --wait, /m);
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
  // A program may put any number of blank lines around it.
  desk.given = `${"\n".repeat(SENT_MAX)}${LINK}${" ".repeat(SENT_MAX)}\n`;
  assert.equal(await desk.run("start", "-"), 0, desk.said);
  assert.deepEqual(desk.opened.slice(1).map(readJobLink), [{ kind: "address", address: LINK }]);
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

void test("show says that the agent works only while it does", soon, async () => {
  const desk = new Desk("show-works");
  const says = async () => {
    assert.equal(await desk.run("show", "1"), 0);
    return desk.printed.split("\n")[2]?.trim();
  };
  await desk.store(adding("Baker"));
  await desk.store(joinLine(1, {}));
  assert.equal(await says(), "Waits its turn");
  await desk.store(startRun(1, "codex"));
  assert.equal(await says(), "The agent is working");
  await desk.store(endRun(1, "failed", cutOff));
  const closed = "ApplyCalm closed before the agent finished. Your saved work is still here.";
  assert.equal(await says(), closed);
  await desk.store(startRun(1, "codex"));
  await desk.store(endRun(2, "ended"));
  assert.equal(await says(), "Location: Leeds");
});

void test("send hands the open app a message and waits until it is kept", soon, async () => {
  const desk = new Desk("send");
  await desk.store(adding("Baker"));
  assert.equal(await desk.run("send", "1", "Use the short CV"), 4);
  assert.match(desk.said, /is not open, so the message was not sent/);
  desk.app = (message) => {
    desk.meanwhile = [() => desk.store(keepMessage(Number(message.application), message))];
  };
  desk.given = "First line\r\nSecond line\n";
  assert.equal(await desk.run("send", "1", "-"), 0);
  assert.equal(desk.said, "Your message is in application 1.\n");
  const text = "First line\nSecond line";
  const [message] = desk.handed.slice(-1);
  const { at, handed } = message ?? {};
  assert.deepEqual(message, { command: "send", application: "1", text, at, handed });
  desk.app = () => {};
  assert.equal(await desk.run("send", "1", "Another one"), 4);
  assert.match(desk.said, /^Your message did not arrive/);
});

void test(
  "of two sends of the same words, the one the app dropped did not arrive",
  soon,
  async () => {
    const desk = new Desk("send-twice");
    await desk.store(adding("Baker"));
    const text = "Use the short CV";
    assert.equal(await desk.run("send", "1", text), 4);
    const [other] = desk.handed;
    assert.ok(other);
    // The app keeps the other command's message while this one waits.
    desk.app = () => {
      desk.meanwhile = [() => desk.store(keepMessage(1, other))];
    };
    assert.equal(await desk.run("send", "1", text), 4);
    assert.match(desk.said, /^Your message did not arrive/);
  },
);

void test("send ends at once when its application is deleted meanwhile", soon, async () => {
  const desk = new Desk("send-deleted");
  await desk.store(adding("Baker"));
  desk.app = () => {
    const [workspace, aside] = [join(desk.data, "workspace"), join(desk.data, "aside")];
    desk.meanwhile = [() => desk.store(deleteApplication(workspace, 1, aside))];
  };
  assert.equal(await desk.run("send", "1", "Use the short CV"), 4);
  assert.match(desk.said, /^No application has the number 1/);
  assert.equal(desk.pauses, 1);
});

void test(
  "send says that a message did not arrive when the app starts on a restored backup",
  soon,
  async () => {
    const text = "Use the short CV";
    const backup = new Desk("send-restored-backup");
    // Another job has the number there, and the same words from before.
    await backup.store(Effect.andThen(adding("Cook"), keepMessage(1, text)));
    const desk = new Desk("send-restored");
    await desk.store(adding("Baker"));
    await desk.pause(1000);
    const workspace = join(desk.data, "workspace");
    desk.app = () => {
      // For a moment the folder is in neither place.
      desk.meanwhile = [
        async () => renameSync(workspace, join(desk.data, "aside")),
        async () => {},
        async () => renameSync(join(backup.data, "workspace"), workspace),
      ];
    };
    assert.equal(await desk.run("send", "1", text), 4);
    assert.equal(desk.meanwhile.length, 0);
    assert.match(desk.said, /^Your message did not arrive/);
  },
);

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
  assert.ok("kept" in readMessage("1", "a".repeat(MESSAGE_MAX), { at: 0, handed: randomUUID() }));
});

void test("on Windows a link or a text is taken from standard input alone", soon, async () => {
  const desk = new Desk("windows");
  desk.rereads = true;
  await desk.store(adding("Cartographer"));
  desk.app = (message) => {
    desk.meanwhile = [() => desk.store(keepMessage(Number(message.application), message))];
  };
  // The command prompt and PowerShell both run an example of this shape.
  for (const [words, example] of [
    [["start", LINK], 'cmd /c "applycalm-cli start - < link.txt"'],
    [["start", LINK, "--wait"], 'cmd /c "applycalm-cli start - < link.txt"'],
    [["send", "1", "Lead with the map work."], 'cmd /c "applycalm-cli send 1 - < message.txt"'],
  ] as const) {
    assert.equal(await desk.run(...words), 4, words.join(" "));
    assert.ok(desk.said.includes(example), desk.said);
  }
  assert.deepEqual([desk.opened, desk.handed], [[], []]);
  desk.given = LINK;
  assert.equal(await desk.run("start", "-"), 0, desk.said);
  desk.given = "Lead with the map work.";
  assert.equal(await desk.run("send", "1", "-"), 0, desk.said);
  assert.deepEqual([desk.opened.length, desk.handed.length], [1, 1]);
  await desk.run("help");
  assert.doesNotMatch(desk.printed, /start LINK|NUMBER TEXT/);
});

/** Sends `given` from standard input to an open app, on a workspace of its own. */
const sentAs = async (name: string, given: string, rereads = true) => {
  const desk = new Desk(`letters-${name}`);
  desk.rereads = rereads;
  desk.given = given;
  await desk.store(adding("Cartographer"));
  desk.app = (message) => {
    desk.meanwhile = [() => desk.store(keepMessage(Number(message.application), message))];
  };
  return { code: await desk.run("send", "1", "-"), said: desk.said, handed: desk.handed.length };
};

void test("on Windows send refuses letters that arrived as question marks", soon, async () => {
  // What Windows PowerShell 5.1 passes on of words in Arabic, alone and beside English ones.
  // Letters outside English before English ones look the same as marks somebody typed there.
  const lost = ["??? ??? ???????\r\n", "Lead with (???????)", "????", "??Next", "✈️??Next"];
  for (const [at, words] of lost.entries()) {
    const { code, said, handed } = await sentAs(`lost-${at}`, words);
    assert.deepEqual([code, handed], [4, 0], words);
    assert.match(said, /question marks where letters may have been/);
    assert.match(said, /If you typed them yourself, put them right after a word/);
    assert.ok(said.includes('cmd /c "applycalm-cli send 1 - < message.txt"'), said);
  }
  const whole = [
    "Next??",
    "Why the map work??",
    "هل هذا كافٍ??",
    "ركز على الخرائط؟",
    "Is 5 enough?",
  ];
  for (const [at, words] of whole.entries()) {
    const { code, said, handed } = await sentAs(`whole-${at}`, words);
    assert.deepEqual([code, handed], [0, 1], said);
  }
  assert.equal((await sentAs("elsewhere", "??", false)).code, 0);
});

void test(
  "an app that does not open is told of in the app's language, with the system's reason",
  soon,
  async () => {
    const desk = new Desk("broken");
    desk.broken = new AppNotOpened("spawn EACCES");
    for (const [language, says] of [
      ["en", /^ApplyCalm did not open\. Open it yourself/u],
      ["ar", /لم يُفتح ApplyCalm/u],
    ] as const) {
      const settings = JSON.stringify({ language, appearance: "system" });
      writeFileSync(join(desk.data, "settings.json"), settings);
      assert.equal(await desk.run("start", LINK), 4);
      assert.match(desk.said, says);
      assert.match(desk.said, /spawn EACCES/u);
    }
  },
);
