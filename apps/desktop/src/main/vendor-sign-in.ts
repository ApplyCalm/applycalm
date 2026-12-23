// One run of a vendor's own sign-in or sign-out. ApplyCalm reads the link and the code the tool
// prints, and never its account, which some tools print too. No word of it is kept or logged.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, watch } from "node:fs";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { signInCode, signInLink } from "@applycalm/harness-bridge/cli/sign-in";
import { endGroup } from "./program-group.ts";

/** How long a stopped tool has to end by itself, as T3 Code gives it. */
const STOP_MS = 3_000;
/** Why a run ends with the app, which cannot wait for the tool to end by itself. */
export const CLOSED = "closed";
/** The most of a tool's words read for its link and code. */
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
  /** Hears each line-complete stretch of what the tool printed so far. */
  readonly heard?: (words: string) => void;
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
    let words = "";
    const listen = (part: string) => {
      words = (words + part).slice(-MOST_WORDS);
      // A link cut in two by the pipe is whole once its line is.
      run.heard?.(stripVTControlCharacters(words.slice(0, words.lastIndexOf("\n") + 1)));
    };
    for (const stream of [child.stdout, child.stderr])
      stream.setEncoding("utf8").on("data", listen);
    let force: NodeJS.Timeout | undefined;
    const stop = () => {
      if (run.signal.reason === CLOSED) return endGroup(child, run);
      endGroup(child, run, "SIGTERM");
      force = setTimeout(() => endGroup(child, run), STOP_MS);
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

// Claude Code opens the program BROWSER names. This one keeps the link beside itself instead, as T3
// Code does, because the link it prints is another one, whose page gives a code to paste.
const KEEP_LINK = `#!/bin/sh
printf '%s\\n' "$@" > "\${0%/*}/part" && mv "\${0%/*}/part" "\${0%/*}/link"
`;

async function caughtLink(cwd: string, signal: AbortSignal, found: (words: string) => void) {
  const file = join(cwd, "link");
  await writeFile(join(cwd, "browser"), KEEP_LINK, { mode: 0o700, flag: "wx" });
  watch(cwd, { signal }, () => {
    if (existsSync(file)) found(readFileSync(file, "utf8"));
  });
  return { BROWSER: join(cwd, "browser") };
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
  const show = (next: VendorPage) => {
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
  const over = new AbortController();
  const ends = AbortSignal.any([run.signal, over.signal]);
  try {
    const browser = await caughtLink(run.cwd, ends, (words) =>
      show({ link: signInLink(provider, words) }),
    );
    return await runVendor({ ...run, env: { ...run.env, ...browser } });
  } finally {
    over.abort();
  }
}
