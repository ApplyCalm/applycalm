// Runs the program for one command of the command line tool, with no window and before the app
// itself would start (ARCHITECTURE §9). The app's own program is the only one the packages hold
// that can read a workspace, as its fuses keep it from running a script.
import { spawn } from "node:child_process";
import { readSync } from "node:fs";
import { sep } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { app } from "electron";
import { SOURCE_LANGUAGE } from "../../shared/languages.ts";
import { CODES } from "./lines.ts";
import { inLine } from "./plain.ts";
import { type Outside, runCommand } from "./run.ts";
import { commandIn, type Handover, type WrongText } from "./words.ts";

/** Room for the longest message in any script, and blank lines around it. */
const INPUT_BYTES = 64 * 1024;

/** Reads what is left on standard input into `into`, and gives how many bytes `into` holds. */
function filled(into: Buffer, have = 0): number {
  const read = have < into.length ? readSync(0, into, have, into.length - have, null) : 0;
  return read === 0 ? have : filled(into, have + read);
}

/** The words another program or a file gave on standard input. */
export function readInput(): { readonly text: string } | { readonly wrong: WrongText } {
  const bytes = Buffer.alloc(INPUT_BYTES + 1);
  const length = filled(bytes);
  if (length > INPUT_BYTES) return { wrong: "tooLong" };
  const given = bytes.subarray(0, length);
  const text = given.toString("utf8");
  return Buffer.from(text, "utf8").equals(given) ? { text } : { wrong: "notPlain" };
}

/** Writes to `stream`. A reader that left, such as `head`, has all it wanted. */
function writerTo(stream: NodeJS.WriteStream): Outside["print"] {
  let over = false;
  // Without a listener, a write to a closed pipe would end in a box of the system's.
  stream.on("error", () => {
    over = true;
  });
  return (text) =>
    new Promise((done, fail) => {
      if (over) return done();
      stream.write(text, (error) => {
        if (error && !("code" in error && error.code === "EPIPE")) fail(error);
        else done();
      });
    });
}

/** The file to start as the app. An AppImage's own files are gone once this program ends. */
function appFile({ APPIMAGE, APPDIR }: NodeJS.ProcessEnv): string {
  const inside = APPDIR !== undefined && process.execPath.startsWith(`${APPDIR}${sep}`);
  return inside && APPIMAGE ? APPIMAGE : process.execPath;
}

/**
 * Starts the app with `link`, as the system does for the bookmark. An app that is open takes it
 * from this second start, and otherwise the started one stays open.
 */
const openApp = (link: string, env: NodeJS.ProcessEnv): Promise<void> =>
  new Promise((done, fail) => {
    const started = spawn(appFile(env), [link], { detached: true, stdio: "ignore", env });
    started.once("error", fail);
    started.once("spawn", () => {
      started.unref();
      done();
    });
  });

/** Gives `message` to the app that holds the lock of this data folder, if one is open. */
function handOver(message: Handover): boolean {
  if (!app.requestSingleInstanceLock(message)) return true;
  app.releaseSingleInstanceLock();
  return false;
}

/**
 * Runs the command the program was started for as `argv` and ends the program, or returns when it
 * was started as the app. `env` is what a command starts the app with.
 */
export async function runIfCommand(argv: readonly string[], env: NodeJS.ProcessEnv): Promise<void> {
  const words = commandIn(argv);
  if (words === undefined) return undefined;
  if (process.platform === "darwin") app.setActivationPolicy("prohibited");
  const say = writerTo(process.stderr);
  const outside = {
    data: app.getPath("userData"),
    systemLanguages: app.getPreferredSystemLanguages(),
    print: writerTo(process.stdout),
    say,
    input: async () => readInput(),
    rereads: process.platform === "win32",
    open: (link: string) => openApp(link, env),
    handOver,
    now: Date.now,
    pause: (ms: number) => pause(ms),
  };
  let code: number = CODES.refused;
  try {
    code = await runCommand(words, outside);
  } catch (error) {
    // Not even the person's language could be read.
    await say(`${inLine(String(error), SOURCE_LANGUAGE)}\n`);
  } finally {
    // Electron would keep a program with an error nothing caught open, behind a box of its own.
    process.exit(code);
  }
  // Electron ends the program in its own time, and nothing of the app may start before it does.
  return new Promise(() => {});
}
