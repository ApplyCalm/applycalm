import type { Finding } from "./lib.ts";
import type { TextFile } from "./messages.ts";

// Attributes whose value a person reads or hears. The linter's jsx-no-literals covers JSX text.
const TEXT_ATTRIBUTES = [
  "aria-label",
  "aria-description",
  "aria-placeholder",
  "aria-roledescription",
  "aria-valuetext",
  "title",
  "alt",
  "placeholder",
  "label",
  "description",
];
const screenCode = /^apps\/[^/]+\/src\/.*\.tsx$/;
const quotedValue =
  String.raw`"[^"]*"|'[^']*'|\{\s*(?:"[^"]*"|'[^']*'|` + "`[^`]*`" + String.raw`)\s*\}`;
const literalAttribute = new RegExp(
  String.raw`(?<![\w-])(?:${TEXT_ATTRIBUTES.join("|")})=(?:${quotedValue})`,
  "g",
);
const word = /\p{L}/u;

/** Rule 23: words in an attribute a person reads come from a message file. */
export function findScreenTextFaults(files: readonly TextFile[]): Finding[] {
  return files
    .filter((file) => screenCode.test(file.path))
    .flatMap((file) =>
      file.text.split("\n").flatMap((line, index) =>
        [...line.matchAll(literalAttribute)]
          .map((match) => match[0])
          .filter((attribute) => word.test(attribute.slice(attribute.indexOf("=") + 1)))
          .map((attribute) => ({
            check: "screen-text",
            file: file.path,
            message: `Line ${index + 1} writes words into an attribute a person reads: ${attribute}`,
            fix: 'Put the words in the message files and pass `t("some.key")`.',
          })),
      ),
    );
}

export const isScreenCode = (path: string): boolean => screenCode.test(path);
