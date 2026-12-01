import { lineOf, withoutComments, withoutToolDescriptions, type Finding } from "./lib.ts";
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
// The same text as an object's property, such as a menu item's label, or set on an element.
const TEXT_PROPERTIES = ["label", "title", "description", "placeholder", "alt", "ariaLabel"];
const SET_PROPERTIES = ["title", "textContent", "innerText", "innerHTML", "ariaLabel", "alt"];
const screenCode = /^(apps|packages)\/[^/]+\/src\/.*\.tsx?$/;
const literal = String.raw`"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|` + "`(?:[^`\\\\]|\\\\.)*`";
const stringLiteral = new RegExp(literal, "g");
const messageKey = /\bt\s*(?:\?\.\s*)?\(\s*(?:"[^"\n]*"|'[^'\n]*')/g;
const attribute = new RegExp(
  String.raw`(?<![\w.-])(?:${TEXT_ATTRIBUTES.join("|")})\s*=\s*` +
    String.raw`(?:"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})`,
  "g",
);
const property = new RegExp(
  String.raw`(?<![\w.-])(?:${TEXT_PROPERTIES.join("|")})\s*:\s*(?:${literal})`,
  "g",
);
const assignment = new RegExp(
  String.raw`\.(?:${SET_PROPERTIES.join("|")})\s*=\s*(?:${literal})`,
  "g",
);
const word = /\p{L}/u;

/** True when a string in the value holds a letter. A message key passed to `t(` is not words. */
function hasWords(value: string): boolean {
  return [...value.replaceAll(messageKey, "").matchAll(stringLiteral)].some((found) =>
    word.test(found[0].replaceAll(/\$\{[^}]*\}/g, "")),
  );
}

function faultsOf(path: string, code: string, pattern: RegExp, where: string): Finding[] {
  return [...code.matchAll(pattern)]
    .filter((found) => hasWords(found[0].slice(found[0].search(/[=:]/) + 1)))
    .map((found) => ({
      check: "screen-text",
      file: path,
      message: `Line ${lineOf(code, found.index)} ${where}: ${found[0].replaceAll(/\s+/g, " ")}`,
      fix: 'Put the words in the message files and pass `t("some.key")`.',
    }));
}

/** Rule 23: words in an attribute or a property a person reads come from a message file. */
export function findScreenTextFaults(files: readonly TextFile[]): Finding[] {
  return files
    .filter((file) => screenCode.test(file.path))
    .flatMap((file) => {
      const code = withoutToolDescriptions(file.path, withoutComments(file.text));
      return [
        ...faultsOf(file.path, code, attribute, "writes words into an attribute a person reads"),
        ...faultsOf(file.path, code, property, "writes words a person reads into the code"),
        ...faultsOf(file.path, code, assignment, "writes words a person reads into the code"),
      ];
    });
}

export const isScreenCode = (path: string): boolean => screenCode.test(path);
