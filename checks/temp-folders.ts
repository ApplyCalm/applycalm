import { lineOf, withoutComments, type Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

const makes = /\bmkdtemp(?:Sync)?\s*\(\s*join\s*\(\s*tmpdir\s*\(/;
// `removeTreeSync` is the one of ours, which goes through no linked folder on Windows.
const removes = /\b(?:rm(?:Sync)?|removeTreeSync)\s*\(/;

/** A test file that makes a folder in the computer's temp folder removes one too (Next 1047). */
export function findTempFolderFaults(files: readonly TextFile[]): Finding[] {
  return files.flatMap(({ path, text }) => {
    const code = withoutComments(path, text);
    const made = makes.exec(code);
    if (made === null || removes.test(code)) return [];
    return [
      {
        check: "temp-folders",
        file: path,
        message: `Line ${lineOf(code, made.index)} makes a folder in the temp folder, and no line removes one.`,
        fix: "Take it from tempFolder in apps/desktop/tests/temp-folder.ts, or remove it as the test ends.",
      },
    ];
  });
}
