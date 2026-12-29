// Runs the program that updates a tool, tells its newest line as it goes, and why it failed, as
// T3 Code's providerMaintenanceRunner.ts does.
import { spawn } from "node:child_process";
import { type FileHandle, mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";

const LOOK_MS = 1000;
const TAIL_BYTES = 10_000;
const LONGEST_LINE = 200;

export interface Installer {
  readonly program: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
  readonly cwd: string;
  readonly platform: NodeJS.Platform;
}

export interface InstallerEnd {
  readonly ok: boolean;
  /** The line that says best why it failed, or nothing when it wrote none. */
  readonly reason: string;
}

const readable = (line: string) => stripVTControlCharacters(line).replace(/\s+/g, " ").trim();

/** The lines of `output` a person can read, each cut to a length that fits the page. */
export const linesOf = (output: string): readonly string[] =>
  output
    .split(/\r\n|\r|\n/)
    .map(readable)
    .filter((line) => line !== "")
    .map((line) => (line.length > LONGEST_LINE ? `${line.slice(0, LONGEST_LINE - 1)}…` : line));

// npm names its code and the paths first, then the error, then where its log is.
const NPM_CODE = /^npm (?:error|ERR!) code E/;
const NPM_DETAIL =
  /^npm (?:error|ERR!)(?: (?:code|syscall|path|dest|errno|file) | A complete log of this run|$)/;

/** The line among `lines` that says best why an installer failed. */
export function reasonIn(lines: readonly string[]): string {
  const code = lines.findIndex((line) => NPM_CODE.test(line));
  const npm = code < 0 ? undefined : lines.slice(code).find((line) => !NPM_DETAIL.test(line));
  const named = lines.findLast((line) => /error|fail/i.test(line) && !NPM_DETAIL.test(line));
  return npm ?? named ?? lines.at(-1) ?? "";
}

async function tailOf(output: FileHandle): Promise<string> {
  const { size } = await output.stat();
  const from = Math.max(0, size - TAIL_BYTES);
  const { buffer, bytesRead } = await output.read(Buffer.alloc(size - from), 0, size - from, from);
  return buffer.toString("utf8", 0, bytesRead);
}

/**
 * Runs `installer` to its end and tells each new line. Nothing here ends it, however long it takes,
 * as a tool replaced by half no longer starts. It writes into a file, so it goes on even when
 * ApplyCalm quits.
 */
export async function runInstaller(
  { program, args, env, cwd, platform }: Installer,
  tell: (line: string) => void,
): Promise<InstallerEnd> {
  const folder = await mkdtemp(join(tmpdir(), "applycalm-update-"));
  try {
    const output = await open(join(folder, "output.txt"), "w+");
    try {
      // Nothing answers its questions, so one that asks reads an end in place of waiting.
      const child = spawn(program, args, {
        env,
        cwd,
        stdio: ["ignore", output.fd, output.fd],
        detached: platform !== "win32",
        windowsHide: true,
      });
      const ended = new Promise<boolean>((resolve) => {
        child.once("error", () => resolve(false));
        child.once("exit", (code) => resolve(code === 0));
      });
      const look = async (told = ""): Promise<boolean> => {
        const ok = await Promise.race([ended, wait(LOOK_MS, undefined)]);
        if (ok !== undefined) return ok;
        const line = linesOf(await tailOf(output)).at(-1) ?? "";
        if (line !== told) tell(line);
        return look(line);
      };
      const ok = await look();
      return { ok, reason: ok ? "" : reasonIn(linesOf(await tailOf(output))) };
    } finally {
      await output.close();
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
