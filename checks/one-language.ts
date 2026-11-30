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

/** A git hook is a shell file by git's own rule, so it holds one command that calls a script. */
export function findHookFaults(file: string, text: string): Finding[] {
  const commands = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
  if (commands.length <= 1) return [];
  return [
    {
      check: "one-language",
      file,
      message: `This hook holds ${commands.length} commands.`,
      fix: "Keep one line that calls a TypeScript file in `checks/`, and move the rest into that file.",
    },
  ];
}
