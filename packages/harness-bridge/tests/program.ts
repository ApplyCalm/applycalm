// Stand-ins for the AI tools as programs, for Windows, which starts no script. Claude Code and the
// others are programs there too. Bun makes one of each script, with the words to start it beside it.
import { spawnSync } from "node:child_process";
import { copyFileSync, linkSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const programs = new Map<string, string>();
let shared: string | undefined;

/** The folder of this process's programs, which goes as it ends. */
function folder(): string {
  if (shared !== undefined) return shared;
  const made = mkdtempSync(join(tmpdir(), "stand-in-programs-"));
  process.once("exit", () => rmSync(made, { recursive: true, force: true, maxRetries: 3 }));
  shared = made;
  return made;
}

/** Makes a program that runs `script` with the words of the file beside it before its own. */
function built(script: string): string {
  const program = join(folder(), `${String(programs.size)}.exe`);
  const entry = `${program}.ts`;
  const words = 'JSON.parse(readFileSync(`${process.execPath}.words`, "utf8"))';
  writeFileSync(
    entry,
    `import { readFileSync } from "node:fs";
process.argv.splice(2, 0, ...${words});
await import(${JSON.stringify(script)});
`,
  );
  // A program has no folder of its own, and a stand-in reads its recording beside the script.
  const here = `import.meta.dirname=${JSON.stringify(dirname(script))}`;
  const args = ["build", "--compile", "--define", here, entry, "--outfile", program];
  const { status, stderr } = spawnSync("bun", args);
  if (status !== 0) throw new Error(`The stand-in was not built: ${String(stderr)}`);
  return program;
}

/** Gives `program` a second name, or a copy on another drive, where Windows links no file. */
function put(program: string, place: string): void {
  try {
    linkSync(program, place);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EXDEV")) throw error;
    copyFileSync(program, place);
  }
}

/** Puts a program at `place`, which ends in .exe, that runs `script` with `words` before its own. */
export function plantProgram(script: string, place: string, words: readonly string[]): string {
  const program = programs.get(script) ?? built(script);
  programs.set(script, program);
  put(program, place);
  writeFileSync(`${place}.words`, JSON.stringify(words));
  return place;
}
