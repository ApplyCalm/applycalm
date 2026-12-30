import { matchesAny, type Finding } from "./lib.ts";

const otherLanguage = /\.(js|mjs|cjs|jsx|py|sh|bash|zsh|rb|pl|ps1)$/;

/** Every file of code is TypeScript. The skip list names generated and third-party files. */
export function findLanguageFaults(
  files: readonly string[],
  skipList: readonly string[],
): Finding[] {
  return files
    .filter((file) => otherLanguage.test(file) && !matchesAny(file, skipList))
    .map((file) => ({
      check: "one-language",
      file,
      message: "This file is not TypeScript.",
      fix: "Rewrite it as a `.ts` file and run it with `bun`.",
    }));
}

/** One call of Bun with nothing chained to it, and the file or the script of package.json it runs. */
const CALL = /^(?:exec )?bun (?:run )?([^\s;&|<>()`]+)(?: [^;&|<>()`]*)?$/;

function callsTypeScript(command: string, scripts: ReadonlyMap<string, string>): boolean {
  const named = CALL.exec(command)?.[1] ?? "";
  const script = scripts.get(named);
  const file = script === undefined ? named : CALL.exec(script)?.[1];
  return file?.endsWith(".ts") === true;
}

/** A git hook is a shell file by git's own rule, so it holds one line that calls a TypeScript file. */
export function findHookFaults(
  file: string,
  text: string,
  scripts: ReadonlyMap<string, string>,
): Finding[] {
  const commands = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
  const [command = ""] = commands;
  if (commands.length === 1 && callsTypeScript(command, scripts)) return [];
  return [
    {
      check: "one-language",
      file,
      message:
        commands.length === 1
          ? "This hook calls no TypeScript file."
          : `This hook holds ${commands.length} commands.`,
      fix: "Keep one line that calls a TypeScript file in `checks/`, and move the rest into that file.",
    },
  ];
}
