// What Windows needs to start and end a program: Windows' own tools by their full paths, so no
// program of the same name on the PATH runs, and the program behind npm's command file.
import { readFileSync } from "node:fs";
import { dirname, join, win32 } from "node:path";
import { isBusy, isMissing, isRefused } from "./file-errors.ts";

type Env = Readonly<Record<string, string | undefined>>;

/** The value of `key`, whatever its case, as Windows reads its variables. */
export function windowsVariable(env: Env, key: string): string | undefined {
  const name = Object.keys(env).find((candidate) => candidate.toUpperCase() === key);
  return name === undefined ? undefined : env[name];
}

function systemTool(env: Env, ...parts: readonly string[]): string {
  const folder = windowsVariable(env, "SYSTEMROOT") ?? "";
  // "\Windows" counts as absolute too, but names a folder on whatever drive the app started from.
  const root = /^[a-z]:\\/iu.test(folder) ? folder : "C:\\Windows";
  return win32.join(root, "System32", ...parts);
}

export const powershell = (env: Env): string =>
  systemTool(env, "WindowsPowerShell", "v1.0", "powershell.exe");

const OPENS = "APPLYCALM_OPENS";
const OPENS_WITH = "APPLYCALM_OPENS_WITH";

// The words come in variables, so PowerShell reads none of them as a command. The program it starts
// would hand them on to all it starts, so they go first.
const OPEN = [
  "$ErrorActionPreference = 'Stop'",
  `$program = $env:${OPENS}`,
  `$word = $env:${OPENS_WITH}`,
  `Remove-Item Env:${OPENS}, Env:${OPENS_WITH}`,
  "Start-Process -FilePath $program -ArgumentList $word",
].join("; ");

/**
 * What starts `program` with the one word `word`, and ends at once. A program Node starts on Windows
 * keeps the output of the one that started it, so whoever reads that waits until both have ended.
 * One PowerShell starts keeps nothing. It puts no quotation marks around a word with a space.
 */
export function openApart(env: Env, program: string, word: string) {
  if (/[\s"]/u.test(word))
    throw new Error("The word to open a program with has a space or a quote");
  return {
    command: powershell(env),
    args: ["-NoProfile", "-NonInteractive", "-Command", OPEN],
    env: { ...env, [OPENS]: program, [OPENS_WITH]: word },
  };
}

/** Takes out of `env` what `openApart` gives PowerShell, so nothing the app starts gets the link. */
export function dropOpened(env: NodeJS.ProcessEnv): void {
  for (const name of [OPENS, OPENS_WITH]) delete env[name];
}

/** What ends process `pid` and every program it started, which Windows leaves running by itself. */
export function endTree(env: Env, pid: number) {
  return { command: systemTool(env, "taskkill.exe"), args: ["/pid", String(pid), "/t", "/f"] };
}

// The command file npm writes for a package whose tool is a program (T3 Code's npmShimExecutable).
const SHIM = [
  "@ECHO off",
  "GOTO start",
  ":find_dp0",
  "SET dp0=%~dp0",
  "EXIT /b",
  ":start",
  "SETLOCAL",
  "CALL :find_dp0",
].join("\n");
const SHIM_RUN = /^"%dp0%\\([^"%]+\.exe)" +%\*$/;

function readShim(shim: string): string | undefined {
  try {
    return readFileSync(shim, "utf8");
  } catch (error) {
    // The check of the tool's version then starts the file itself and reports what is wrong.
    if (isMissing(error) || isBusy(error) || isRefused(error)) return undefined;
    throw error;
  }
}

/**
 * The program that `shim` starts, when it is npm's command file and does nothing else. A command
 * file runs only in a shell, which would read a run's arguments as commands of its own.
 */
export function shimProgram(shim: string): string | undefined {
  if (!shim.toLowerCase().endsWith(".cmd")) return undefined;
  const lines = readShim(shim)
    ?.split(/\r?\n/)
    .filter((line) => line !== "");
  if (lines?.slice(0, -1).join("\n") !== SHIM) return undefined;
  const target = SHIM_RUN.exec(lines.at(-1) ?? "")?.[1];
  if (target === undefined) return undefined;
  return join(dirname(shim), ...target.split("\\"));
}
