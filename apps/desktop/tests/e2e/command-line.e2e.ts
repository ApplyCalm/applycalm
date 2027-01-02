// The command line tool, through the script beside the packed app: a job link goes into the box of
// a new application and waits for the person, a message goes to the agent as a typed one does, and
// the list reads the same with the app open or closed. Made-up data only (AGENTS.md, rule 8).
//   bun apps/desktop/scripts/build.ts --test, then bun apps/desktop/scripts/e2e.ts command-line
import assert from "node:assert/strict";
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdirSync, readlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { text } from "node:stream/consumers";
import { after, test } from "node:test";
import { addApplication } from "@applycalm/core/applications";
import { messagesOf as savedMessages } from "@applycalm/core/messages";
import { runsOf, startRun } from "@applycalm/core/runs";
import { storageLayer } from "@applycalm/core/storage";
import { Effect, Schema } from "effect";
import type { SqlClient } from "effect/sql";
import { endTree, powershell } from "../../src/main/windows-tools.ts";
import { MESSAGE_MAX } from "../../src/shared/job.ts";
import { startFormServer } from "../forms/server.ts";
import {
  appExecutable,
  backgroundEnv,
  fakeHarnessFile,
  freshFolder,
  LIMIT,
  shown,
  startApp,
  STEP_MS,
  watchFront,
} from "./app.ts";
import { boxOf, boxReads } from "./draft-steps.ts";
import { firstTurnCalls, JOB, runsShown, siteCard } from "./job-steps.ts";
import { messagesOf } from "./messages.ts";
import { linkTo, noticeOf, nothingStarted, OTHER } from "./open-link-steps.ts";
import { until } from "./until.ts";

const neverInFront = watchFront();
const forms = await startFormServer();
after(async () => {
  await forms.close();
});
const LINK = forms.pageUrl("employer");
const FORM = forms.pageUrl("greenhouse");
const say = messagesOf("en");
const WINDOWS = process.platform === "win32";
const RESOURCES = process.platform === "darwin" ? "../../Resources" : "../resources";
const SCRIPT = join(
  appExecutable(),
  RESOURCES,
  "bin",
  WINDOWS ? "applycalm-cli.cmd" : "applycalm-cli",
);

/** Starts the script as a terminal does. Windows runs a command file in its command prompt alone. */
function startTool(userData: string, words: readonly string[]) {
  const options = { env: backgroundEnv(userData, {}), timeout: STEP_MS * 2 };
  if (!WINDOWS) return spawn(SCRIPT, words, options);
  const line = ["/d", "/s", "/c", `""${SCRIPT}" ${words.join(" ")}"`];
  return spawn("cmd.exe", line, { ...options, windowsVerbatimArguments: true });
}

/** `words` with their link or text on standard input, as Windows takes one (DEVELOPERS.md). */
function onInput(words: readonly string[], input: string) {
  const at = new Map([
    ["start", 1],
    ["send", 2],
  ]).get(words[0] ?? "");
  if (!WINDOWS || at === undefined || words[at] === "-") return { words, input };
  return { words: words.with(at, "-"), input: words[at] ?? "" };
}

/** Runs the tool on the data of `userData`, with `input` on its standard input. */
async function tool(userData: string, given: readonly string[], typed = "") {
  const { words, input } = onInput(given, typed);
  const child = startTool(userData, words);
  child.stdin.end(input);
  const over = new Promise<number | null>((done) => child.once("exit", done));
  const [all, said, code] = await Promise.all([text(child.stdout), text(child.stderr), over]);
  // Electron writes an empty line of its own first on Windows, apart from the terminal's prompt.
  return { code, printed: WINDOWS ? all.replace(/^\r\n/, "") : all, said };
}

const Listed = Schema.fromJsonString(
  Schema.Struct({
    applications: Schema.Array(
      Schema.Struct({
        number: Schema.Int,
        company: Schema.NullOr(Schema.String),
        status: Schema.String,
      }),
    ),
  }),
);

/** The applications the tool lists for a program. */
async function listed(userData: string) {
  const { code, printed } = await tool(userData, ["list", "--json"]);
  assert.equal(code, 0);
  return Schema.decodeUnknownSync(Listed)(printed).applications;
}

void test("a link and a message from the tool go the way of the app's own box", LIMIT, async () => {
  const userData = freshFolder("command-line");
  writeFileSync(fakeHarnessFile(userData), `${JSON.stringify(firstTurnCalls(FORM))}\n`);
  const app = await startApp(userData, { language: "en", appearance: "light" });
  try {
    const { page } = app;
    const waiting = tool(userData, ["start", "-", "--wait"], `${LINK}\n`);
    await boxReads(page, LINK);
    await nothingStarted(page, userData);
    const duplicate = await tool(userData, ["start", LINK, "--wait"]);
    assert.equal(duplicate.code, 4, duplicate.said);
    assert.match(duplicate.said, /another command is already waiting for this link/i);
    assert.equal(duplicate.printed, "");
    assert.equal(await noticeOf(page).count(), 0);
    await boxReads(page, LINK);
    assert.deepEqual(await listed(userData), []);
    await page.getByRole("button", { name: say("composer.send"), exact: true }).click();
    await siteCard(page, say, FORM);
    const waited = await waiting;
    assert.equal(waited.code, 2, waited.said);
    assert.match(waited.printed, new RegExp(`^1 {2}${JOB.role}, ${JOB.company}\\n {3}Needs you`));
    const one = { number: 1, company: JOB.company, status: "needsYou" };
    assert.deepEqual(await listed(userData), [one]);

    // The words of a message may themselves name a link, which stays a part of the message.
    const words = `Lead with the map work.\nمرحبًا ${linkTo(OTHER)}`;
    const sent = await tool(userData, ["send", "1", "-"], `${words}\n`);
    assert.equal(sent.code, 0, sent.said);
    const named = await tool(userData, ["send", "1", linkTo(OTHER)]);
    assert.equal(named.code, 0, named.said);
    const said = page.locator('[data-from="person"]');
    await shown(said.getByText("Lead with the map work."), { timeout: STEP_MS });
    await shown(said.getByText(linkTo(OTHER), { exact: true }), { timeout: STEP_MS });
    assert.equal(await noticeOf(page).count(), 0);
    const longest = await tool(userData, ["send", "1", "-"], "求".repeat(MESSAGE_MAX));
    assert.equal(longest.code, 0, longest.said);
    const kept = await page.evaluate(() => window.applycalm.getJob("1"));
    assert.equal(kept.messages.at(-1)?.text, "求".repeat(MESSAGE_MAX));
    // The site card still waits for the person, and the message started no turn.
    await siteCard(page, say, FORM);
    assert.equal((await runsShown(page)).length, 1);
    await app.close();
    assert.deepEqual(await listed(userData), [one]);
    const closed = await tool(userData, ["send", "1", "Is anyone there?"]);
    assert.equal(closed.code, 4);
    assert.match(closed.said, /is not open, so the message was not sent/);
  } finally {
    await app.close();
  }
});

/** Ends the program `pid` on Windows and all it started, and says whether that was done. */
function endsTree(pid: number): boolean {
  const { command, args } = endTree(process.env, pid);
  return spawnSync(command, args).status === 0;
}

/**
 * Ends the waiting command as Ctrl+C does on a Mac and Linux. Windows sends that from a console
 * alone, so there the command prompt and its program are ended from outside.
 */
const interrupt = (child: ChildProcess): boolean =>
  WINDOWS ? endsTree(child.pid ?? 0) : child.kill("SIGINT");

void test(
  "once a waiting command was ended, a new one waits for the same link (ar-dark)",
  LIMIT,
  async () => {
    const userData = freshFolder("command-line-interrupted");
    const app = await startApp(userData, { language: "ar", appearance: "dark" });
    const arabic = messagesOf("ar");
    const waitAndInterrupt = async () => {
      const child = startTool(userData, ["start", WINDOWS ? "-" : LINK, "--wait"]);
      child.stdin.end(LINK);
      const closed = new Promise<void>((done) => child.once("close", () => done()));
      try {
        await boxReads(app.page, LINK);
        const duplicate = await tool(userData, ["start", "-", "--wait"], LINK);
        assert.equal(duplicate.code, 4, duplicate.said);
        assert.ok(duplicate.said.includes(arabic("commandLine.alreadyWaiting")), duplicate.said);
        assert.equal(duplicate.printed, "");
        assert.equal(await noticeOf(app.page).count(), 0);
        await nothingStarted(app.page, userData);
      } finally {
        const interrupted = interrupt(child);
        await closed;
        assert.ok(interrupted, "the waiting command had already ended");
        // Windows gives a program that was ended the code 1.
        assert.ok(
          child.signalCode === "SIGINT" || child.exitCode === (WINDOWS ? 1 : 130),
          `The command exited with ${String(child.signalCode ?? child.exitCode)}`,
        );
      }
    };
    try {
      await waitAndInterrupt();
      await boxOf(app.page, arabic).fill("");
      await boxReads(app.page, "");
      await waitAndInterrupt();
    } finally {
      await app.close();
    }
  },
);

/** The program that holds this test's own data folder, which the link of Chromium's lock names. */
function lockedBy(userData: string): string | undefined {
  try {
    return /-(\d+)$/.exec(readlinkSync(join(userData, "SingletonLock")))?.[1];
  } catch {
    return undefined;
  }
}

/** The app that was opened with the link, whose port is this test's own. Windows has no such lock. */
function openedOnWindows(): string | undefined {
  const list =
    'Get-CimInstance Win32_Process -Filter "Name=\'ApplyCalm.exe\'" | ForEach-Object { "$($_.ProcessId) $($_.CommandLine)" }';
  const words = ["-NoProfile", "-NonInteractive", "-Command", list];
  const { stdout } = spawnSync(powershell(process.env), words, { encoding: "utf8" });
  const opened = stdout.split(/\r?\n/).find((line) => line.trim().endsWith(` ${linkTo(LINK)}`));
  return opened?.split(" ")[0];
}

/**
 * Runs `work` while the app the tool opened on `userData` is there, and ends that app after it by
 * its own process id, also when `work` fails.
 */
async function withOpened(userData: string, work: () => Promise<void>): Promise<void> {
  const pid = await until("app", () => (WINDOWS ? openedOnWindows() : lockedBy(userData)));
  const runs = () => {
    if (WINDOWS) return openedOnWindows() === pid;
    const { stdout } = spawnSync("ps", ["-p", pid, "-o", "command="], { encoding: "utf8" });
    return stdout.trim() === `${appExecutable()} ${linkTo(LINK)}`;
  };
  try {
    assert.ok(runs(), "the app was opened with the link");
    await work();
  } finally {
    if (runs() && !(WINDOWS && endsTree(Number(pid)))) process.kill(Number(pid), "SIGTERM");
    await until("end of the app", () => (runs() ? undefined : true));
  }
}

const adding = (roleTitle: string, sourceUrl: string) => {
  const { company } = JOB;
  return addApplication({
    company,
    roleTitle,
    location: null,
    sourceUrl,
    status: "in_progress",
  });
};

void test(
  "a link opens the closed app, which keeps an early message and first goes on with its own turn",
  LIMIT,
  async () => {
    const userData = freshFolder("command-line-closed");
    const workspace = join(userData, "workspace");
    mkdirSync(workspace, { recursive: true });
    const store = <A, E>(work: Effect.Effect<A, E, SqlClient.SqlClient>) =>
      Effect.runPromise(work.pipe(Effect.provide(storageLayer(workspace))));
    const messaged = await store(adding(JOB.role, LINK));
    // The app closed on a turn of the other one, which goes on by itself at the next start.
    const cutOff = await store(adding("Baker", FORM));
    await store(startRun(cutOff, "codex"));
    const { code, said } = await tool(userData, ["start", LINK]);
    assert.equal(code, 0, said);
    await withOpened(userData, async () => {
      const early = await tool(userData, ["send", String(messaged), "Lead with the map work."]);
      assert.equal(early.code, 0, early.said);
      const kept = await store(savedMessages(messaged));
      assert.deepEqual(
        kept.map((message) => message.text),
        ["Lead with the map work."],
      );
      const begun = await until(
        "turn of the message",
        async () => (await store(runsOf(messaged)))[0],
      );
      const [, wentOn] = await store(runsOf(cutOff));
      assert.ok(wentOn && wentOn.id < begun.id, "the turn the app closed on went on first");
    });
  },
);

void test("the app never came to the front", LIMIT, neverInFront);
