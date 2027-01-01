// Runs one command of the command line tool (ARCHITECTURE §9). `list` and `show` read the workspace
// and change nothing. `start` and `send` hand the app what a job link and a typed message hand it,
// so the app asks there whatever it asks a person.
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { ApplicationNotFound, statusOf } from "@applycalm/core/applications";
import { isHandedKept } from "@applycalm/core/messages";
import { readWorkspace, WorkspaceUnread } from "@applycalm/core/read-only";
import { Effect } from "effect";
import type { SqlClient } from "effect/sql";
import { linkTo, readJobLink } from "../../shared/job-link.ts";
import { MESSAGE_MAX } from "../../shared/job.ts";
import { sentJob } from "../../shared/sent-job.ts";
import { startMainI18n } from "../main-i18n.ts";
import { NotPrivate } from "../private-folder.ts";
import { peekSettings } from "../settings-store.ts";
import { listEntries, showEntry, VERSION } from "./entries.ts";
import { TAKEN_MS } from "./handover.ts";
import {
  BY_FILE,
  CODES,
  helpLines,
  listLines,
  showLines,
  type Speech,
  speechOf,
  stageLines,
} from "./lines.ts";
import { AppNotOpened } from "./open-app.ts";
import { asJson, inLine } from "./plain.ts";
import { POLL_MS, type Seen, seen } from "./quiet.ts";
import { reserveWait, UnsafeWaitPath } from "./run-wait.ts";
import { isEnd, type Stage, startedFrom } from "./stage.ts";
import { type Command, type Handover, readMessage, readWords, type WrongText } from "./words.ts";

/** What a command reaches outside the workspace: its terminal, the app and the clock. */
export interface Outside {
  /** The app's data folder. */
  readonly data: string;
  readonly systemLanguages: readonly string[];
  /** Writes what the command was asked for. */
  readonly print: (text: string) => Promise<void>;
  /** Writes what the person reads beside it, such as why a command was refused. */
  readonly say: (text: string) => Promise<void>;
  /** The text on standard input, or why it is no message. */
  readonly input: () => Promise<{ readonly text: string } | { readonly wrong: WrongText }>;
  /** Whether the terminal can run a part of the words it passes on, as the script of Windows does. */
  readonly rereads: boolean;
  /** Starts the app with a job link, or hands the link to the app that is open. */
  readonly open: (link: string) => Promise<void>;
  /** Hands a message to the open app, and answers whether one is open. */
  readonly handOver: (message: Handover) => boolean;
  readonly now: () => number;
  /** The time that went by, which no change of the computer's clock moves. */
  readonly elapsed: () => number;
  readonly pause: (ms: number) => Promise<void>;
}

/** Why a command was not carried out, in the person's words. */
class NotDone extends Error {}

interface Run extends Outside {
  readonly speech: Speech;
}

/**
 * Question marks where a word starts. Windows PowerShell 5.1 passes each letter outside English on
 * as one, and what the letters were is gone by then, also before the English ones of a word.
 */
const LOST_LETTERS = /(?<!\?|[\p{L}\p{N}]\p{M}*)\?{2,}/u;

/**
 * How long an application stays the same with no turn at work before the wait ends. The workspace
 * does not say whether a turn that ended leads to another, which the app starts in a few seconds,
 * nor whether the app opens again and takes up a turn it closed on, which takes longer.
 */
const LIMITS_MS: Readonly<Partial<Record<Stage, number>>> = { idle: 10_000, cutOff: 60_000 };
/** How long the app has to keep a message, with time to write one it took at the last moment. */
const KEEP_MS = TAKEN_MS + 10_000;

const read = <A, E>(
  { data }: Outside,
  reading: Effect.Effect<A, E, SqlClient.SqlClient>,
): Promise<A> => Effect.runPromise(readWorkspace(join(data, "workspace"), reading));

const print = (run: Run, lines: readonly string[]) => run.print(`${lines.join("\n")}\n`);
const say = (run: Run, ...lines: readonly string[]) => run.say(`${lines.join("\n")}\n`);

async function list(run: Run, json: boolean): Promise<number> {
  const applications = await read(run, listEntries);
  await print(
    run,
    json ? [asJson({ version: VERSION, applications })] : listLines(run.speech, applications),
  );
  return CODES.ready;
}

async function show(run: Run, id: number, json: boolean): Promise<number> {
  const application = await read(run, showEntry(id));
  await print(
    run,
    json ? [asJson({ version: VERSION, application })] : showLines(run.speech, application),
  );
  return CODES.ready;
}

/**
 * Reads the workspace, or nothing while the app has yet to make it or to bring it up to date, which
 * it does as it opens. One of a newer build it cannot open, so that is refused.
 */
async function readOnceOpen<A, E>(
  run: Run,
  reading: Effect.Effect<A, E, SqlClient.SqlClient>,
): Promise<A | undefined> {
  try {
    return await read(run, reading);
  } catch (error) {
    if (error instanceof WorkspaceUnread && error.why !== "newer") return undefined;
    throw error;
  }
}

/** Waits until the person started `link` in the app, and gives the application's number. */
async function started(run: Run, link: string, since: string): Promise<number> {
  const id = await readOnceOpen(run, startedFrom(link, since));
  if (id !== undefined) return id;
  await run.pause(POLL_MS);
  return started(run, link, since);
}

/** Waits until application `id` needs the person or its work ended, and gives the exit code. */
async function ended(run: Run, id: number, before?: Seen): Promise<number> {
  // One read gives the code and the words, so they tell of the same moment.
  const reading = showEntry(id).pipe(
    Effect.catchTag("ApplicationNotFound", () => Effect.succeed(undefined)),
  );
  const from = run.elapsed();
  const entry = await read(run, reading);
  const to = run.elapsed();
  // The person deleted it meanwhile.
  if (entry === undefined || entry.stage === "stopped") {
    await print(run, [run.speech.t("commandLine.stopped")]);
    return CODES.stopped;
  }
  const now = seen({ as: JSON.stringify(entry), from, to }, before);
  const stage = now.ms >= (LIMITS_MS[entry.stage] ?? Infinity) ? "needsYou" : entry.stage;
  if (!isEnd(stage)) {
    await run.pause(POLL_MS);
    return ended(run, id, now);
  }
  await print(run, stageLines(run.speech, { ...entry, stage }));
  return CODES[stage];
}

/**
 * The link or the text of a command: `words` themselves, or what is on standard input for `-`.
 * `byFile` is the command that takes them from a file.
 */
function givenBy(run: Run, words: string, byFile: string): ReturnType<Outside["input"]> {
  if (words === "-") return run.input();
  // What the terminal ran is done. Refusing always keeps anyone from building on this form.
  if (run.rereads) throw new NotDone(run.speech.t("commandLine.byInput", { command: byFile }));
  return Promise.resolve({ text: words });
}

async function start(run: Run, words: string, wait: boolean): Promise<number> {
  const { t } = run.speech;
  const given = await givenBy(run, words, BY_FILE.start);
  // Another program may put blank lines around it, which are no part of its length.
  const job = sentJob("text" in given ? given.text.trim() : "");
  const link = job.kind === "link" ? linkTo(job.link) : undefined;
  if (job.kind !== "link" || link === undefined || readJobLink(link).kind !== "address")
    throw new NotDone(t("commandLine.notLink"));
  await readOnceOpen(run, Effect.void);
  const release = wait ? reserveWait(run.data, job.link) : undefined;
  if (wait && release === undefined) throw new NotDone(t("commandLine.alreadyWaiting"));
  try {
    const since = new Date(run.now()).toISOString();
    await run.open(link);
    await say(run, t("commandLine.opened", { product: t("product") }));
    if (!wait) return CODES.ready;
    await say(run, t("commandLine.waiting"));
    const id = await started(run, job.link, since);
    await say(run, t("commandLine.started", { number: id }));
    return await ended(run, id);
  } finally {
    // A leftover file holds no lock. Keep the result or the error the command already has.
    try {
      release?.();
    } catch {
      await say(run, t("commandLine.waitCleanup"));
    }
  }
}

function wrongText({ t }: Speech, wrong: WrongText): NotDone {
  if (wrong === "noText") return new NotDone(t("commandLine.noText"));
  if (wrong === "tooLong") return new NotDone(t("commandLine.tooLong", { max: MESSAGE_MAX }));
  return new NotDone(t("commandLine.notPlain"));
}

/** Whether `message` is kept now. It is not while the app puts a restored workspace in place. */
async function isKeptNow(run: Run, message: Handover): Promise<boolean> {
  try {
    const kept = Effect.gen(function* () {
      if (yield* isHandedKept(message.handed)) return true;
      // Nothing keeps it once the person deleted the application.
      yield* statusOf(Number(message.application));
      return false;
    });
    return await read(run, kept);
  } catch (error) {
    if (error instanceof WorkspaceUnread) return false;
    throw error;
  }
}

/** Whether the app kept `message`, asked until it did or its time is over. */
async function isKept(run: Run, message: Handover): Promise<boolean> {
  if (await isKeptNow(run, message)) return true;
  if (run.now() - message.at > KEEP_MS) return false;
  await run.pause(POLL_MS / 5);
  return isKept(run, message);
}

async function send(run: Run, application: string, words: string): Promise<number> {
  const { t } = run.speech;
  const command = BY_FILE.send(application);
  const given = await givenBy(run, words, command);
  const over = { at: run.now(), handed: randomUUID() };
  const message = "wrong" in given ? given : readMessage(application, given.text, over);
  if ("wrong" in message) throw wrongText(run.speech, message.wrong);
  if (run.rereads && LOST_LETTERS.test(message.kept.text))
    throw new NotDone(t("commandLine.lostLetters", { command }));
  await read(run, statusOf(Number(application)));
  const product = t("product");
  if (!run.handOver(message.kept)) throw new NotDone(t("commandLine.closed", { product }));
  if (!(await isKept(run, message.kept))) throw new NotDone(t("commandLine.notArrived"));
  await say(run, t("commandLine.kept", { number: application }));
  return CODES.ready;
}

async function carriedOut(run: Run, command: Command): Promise<number> {
  if (command.name === "list") return list(run, command.flagged);
  if (command.name === "show") return show(run, Number(command.args[0]), command.flagged);
  if (command.name === "start") return start(run, command.args[0], command.flagged);
  if (command.name === "send") return send(run, ...command.args);
  await print(run, helpLines(run.speech, run.rereads));
  return CODES.ready;
}

/** Why a command was not carried out, a line each. What went wrong unforeseen keeps its reason. */
function whyNot({ t, language }: Speech, error: unknown): readonly string[] {
  const product = t("product");
  if (error instanceof NotDone) return [error.message];
  if (error instanceof UnsafeWaitPath || error instanceof NotPrivate)
    return [t("commandLine.waitFolder")];
  if (error instanceof AppNotOpened)
    return [t("commandLine.notOpened", { product }), inLine(error.message, language)];
  if (error instanceof ApplicationNotFound)
    return [t("commandLine.noApplication", { number: error.id })];
  if (error instanceof WorkspaceUnread) {
    if (error.why === "none") return [t("commandLine.noWorkspace", { product })];
    if (error.why === "older") return [t("commandLine.older", { product })];
    return [t("commandLine.newer", { product })];
  }
  const reason = error instanceof Error ? error.message : String(error);
  return [t("commandLine.broke"), inLine(reason, language)];
}

/** Runs the command that `words` ask for, and gives the exit code of the program. */
export async function runCommand(words: readonly string[], outside: Outside): Promise<number> {
  const { data, systemLanguages } = outside;
  const settings = await peekSettings(join(data, "settings.json"), systemLanguages);
  const run = { ...outside, speech: speechOf(await startMainI18n(settings.language), settings) };
  const { t } = run.speech;
  const command = readWords(words);
  if (command === undefined) {
    const product = t("product");
    await say(
      run,
      t("commandLine.wrongWords", { product }),
      "",
      ...helpLines(run.speech, run.rereads),
    );
    return CODES.refused;
  }
  try {
    return await carriedOut(run, command);
  } catch (error) {
    await say(run, ...whyNot(run.speech, error));
    return CODES.refused;
  }
}
