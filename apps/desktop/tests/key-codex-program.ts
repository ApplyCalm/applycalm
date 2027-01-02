// The made-up Codex as the app starts it: key-codex.ts itself, or a program of it on Windows, which
// starts no script.
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { plantProgram } from "../../../packages/harness-bridge/tests/program.ts";

const SCRIPT = join(import.meta.dirname, "key-codex.ts");

const WINDOWS = process.platform === "win32";

function planted(): string {
  const folder = mkdtempSync(join(tmpdir(), "applycalm-key-codex-"));
  process.once("exit", () => rmSync(folder, { recursive: true, force: true, maxRetries: 3 }));
  return plantProgram(SCRIPT, join(folder, "codex.exe"), []);
}

/** The path of the program. */
export const KEY_CODEX = WINDOWS ? planted() : SCRIPT;

/** The path of the same program in `folder`, where it can be taken away with no harm to another. */
export function codexIn(folder: string): string {
  if (WINDOWS) return plantProgram(SCRIPT, join(folder, "codex.exe"), []);
  const codex = join(folder, "codex");
  symlinkSync(SCRIPT, codex);
  return codex;
}
