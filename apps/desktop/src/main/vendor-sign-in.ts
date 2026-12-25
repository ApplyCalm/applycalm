// One run of a vendor's own sign-in or sign-out. ApplyCalm reads the link and the code the tool
// prints, and never its account, which some tools print too. No word of it is kept or logged.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { signInCode, signInLink } from "@applycalm/harness-bridge/cli/sign-in";
import { endGroup } from "./program-group.ts";

/** How long a stopped tool has to end by itself, as T3 Code gives it. */
const STOP_MS = 3_000;
/** Why a run ends with the app, which cannot wait for the tool to end by itself. */
export const CLOSED = "closed";
/** How often ApplyCalm looks for the link Claude Code hands to the browser. */
const LOOK_MS = 200;
/** The most of a tool's words kept to read with those that come next. */
const MOST_WORDS = 65_536;

export interface VendorPage {
  readonly link?: string | undefined;
  readonly code?: string | undefined;
}

export interface VendorRun {
  readonly program: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  /** A folder of the run's own, which only this person can open. */
  readonly cwd: string;
  readonly platform: NodeJS.Platform;
  /** Ends the tool, and all it started. */
  readonly signal: AbortSignal;
  /** How long the stopped tool has to end by itself. */
  readonly stopMs?: number | undefined;
  /** Hears each line-complete stretch of what the tool printed so far. */
  readonly heard?: (words: string) => void;
}

/** Takes a tool's words as they come, and tells of the lines that are whole. */
export function wordsListener(heard?: (words: string) => void) {
  let words = "";
  return (part: string) => {
    words += part;
    // A link cut in two by the pipe is whole once its line is.
    heard?.(stripVTControlCharacters(words.slice(0, words.lastIndexOf("\n") + 1)));
    // Only now, as one piece can hold the link and more than is kept after it.
    words = words.slice(-MOST_WORDS);
  };
}

/** Runs the tool to its end, and answers whether it ended well by itself. */
export function runVendor(run: VendorRun): Promise<boolean> {
  if (run.signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const child = spawn(run.program, run.args, {
      cwd: run.cwd,
      env: run.env,
      // The input stays open and empty, as a closed one tells Claude Code to stop waiting.
      stdio: ["pipe", "pipe", "pipe"],
      detached: run.platform !== "win32",
    });
    const listen = wordsListener(run.heard);
    for (const stream of [child.stdout, child.stderr])
      stream.setEncoding("utf8").on("data", listen);
    let force: NodeJS.Timeout | undefined;
    const stop = () => {
      if (run.signal.reason === CLOSED) return endGroup(child, run);
      endGroup(child, run, "SIGTERM");
      force = setTimeout(() => endGroup(child, run), run.stopMs ?? STOP_MS);
    };
    run.signal.addEventListener("abort", stop, { once: true });
    const end = (ok: boolean) => {
      clearTimeout(force);
      run.signal.removeEventListener("abort", stop);
      resolve(ok);
    };
    child.once("error", () => end(false));
    child.once("exit", (code) => end(code === 0));
  });
}

// Claude Code opens the program BROWSER names. This one keeps each link beside itself instead, as T3
// Code does, because the link it prints is another one, whose page gives a code to paste.
const KEEP_LINK = `#!/bin/sh
printf '%s\\n' "$@" >> "\${0%/*}/links"
`;

/** Tells of each link handed to the browser, until the function it answers is called. */
async function caughtLink(cwd: string, found: (words: string) => void): Promise<() => void> {
  const file = join(cwd, "links");
  await writeFile(join(cwd, "browser"), KEEP_LINK, { mode: 0o700, flag: "wx" });
  const look = () => {
    if (!existsSync(file)) return;
    const lines = readFileSync(file, "utf8").split("\n").slice(0, -1);
    // The newest page first, as it is the one the tool waits for now.
    found(lines.toReversed().join("\n"));
  };
  // A watch of the folder can miss what comes as it starts, and the link comes once.
  const looking = setInterval(look, LOOK_MS);
  return () => clearInterval(looking);
}

/**
 * Runs `work` with a second path to `cwd` that has no space in it. The data folder's own has one on
 * a Mac, and a program may read BROWSER as a command with its arguments.
 */
async function atPlainPath<T>(cwd: string, work: (path: string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "applycalm-"));
  try {
    const path = join(folder, "run");
    await symlink(cwd, path);
    return await work(path);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

export interface VendorSignIn extends Omit<VendorRun, "heard"> {
  readonly provider: CliProvider;
  /** Hears the page to finish on, again when the tool says more of it. */
  readonly page: (page: VendorPage) => void;
}

/** Whether ApplyCalm opens the page. The other tools open it themselves. */
export const catchesLink = (provider: CliProvider, platform: NodeJS.Platform) =>
  provider === "claude" && platform !== "win32";

export async function runVendorSignIn(run: VendorSignIn): Promise<boolean> {
  const { provider, page } = run;
  let shown: VendorPage = {};
  // A link or a code found once stays until another takes its place, as the words that held it go.
  const show = (found: VendorPage) => {
    const next = { link: found.link ?? shown.link, code: found.code ?? shown.code };
    if (run.signal.aborted || (next.link === shown.link && next.code === shown.code)) return;
    shown = next;
    page(next);
  };
  if (!catchesLink(provider, run.platform))
    return runVendor({
      ...run,
      heard: (words) => {
        // The link Claude Code prints leads to a code to paste, and ApplyCalm takes none.
        if (provider !== "claude")
          show({ link: signInLink(provider, words), code: signInCode(words) });
      },
    });
  const over = await caughtLink(run.cwd, (words) => show({ link: signInLink(provider, words) }));
  try {
    return await atPlainPath(run.cwd, (path) =>
      runVendor({ ...run, env: { ...run.env, BROWSER: join(path, "browser") } }),
    );
  } finally {
    over();
  }
}
