import { braceEnd, stringEnd, stringTexts } from "./lexer.ts";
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
const messageKey = /\bt\s*(?:\?\.\s*)?\(\s*(?:"[^"\n]*"|'[^'\n]*')/g;
// Each ends where its value starts, as a pattern can't tell the end of a nested template.
const attribute = new RegExp(
  String.raw`(?<![\w.-])(?:${TEXT_ATTRIBUTES.join("|")})\s*=\s*(?:"[^"]*"|'[^']*'|(?=\{))`,
  "g",
);
const quote = "(?=[\"'`])";
const property = new RegExp(
  String.raw`(?<![\w.-])(?:${TEXT_PROPERTIES.join("|")})\s*:\s*${quote}`,
  "g",
);
const assignment = new RegExp(String.raw`\.(?:${SET_PROPERTIES.join("|")})\s*=\s*${quote}`, "g");
const word = /\p{L}/u;

/** `value` without the attributes of the tags inside it, as each is read by itself. */
function withoutInner(value: string): string {
  let out = "";
  let from = 0;
  for (const { index } of value.matchAll(/(?<=[\w-])=(?=["'{])/g)) {
    if (index < from) continue;
    out += value.slice(from, index);
    from = value[index + 1] === "{" ? braceEnd(value, index + 1) : stringEnd(value, index + 1);
  }
  return out + value.slice(from);
}

// A string the code compares with, as in `state === "open"`, which nobody reads.
const compared = /[!=]==?\s*(?:"[^"\n]*"|'[^'\n]*')/g;

/** True when a string in the value holds a letter. A message key passed to `t(` is not words. */
function hasWords(value: string): boolean {
  const code = withoutInner(value).replaceAll(messageKey, "").replaceAll(compared, "");
  const texts = stringTexts(code);
  return texts.some((text) => word.test(text));
}

function faultsOf(path: string, code: string, pattern: RegExp, where: string): Finding[] {
  return [...code.matchAll(pattern)]
    .map(({ 0: found, index }) => {
      const value = index + found.length;
      const quoted = pattern === attribute ? value : stringEnd(code, value);
      return {
        index,
        text: code.slice(index, code[value] === "{" ? braceEnd(code, value) : quoted),
      };
    })
    .filter(({ text }) => hasWords(text.slice(text.search(/[=:]/))))
    .map(({ index, text }) => ({
      check: "screen-text",
      file: path,
      message: `Line ${lineOf(code, index)} ${where}: ${text.replaceAll(/\s+/g, " ")}`,
      fix: 'Put the words in the message files and pass `t("some.key")`.',
    }));
}

/** Rule 23: words in an attribute or a property a person reads come from a message file. */
export function findScreenTextFaults(files: readonly TextFile[]): Finding[] {
  return files
    .filter((file) => screenCode.test(file.path))
    .flatMap((file) => {
      const code = withoutToolDescriptions(file.path, withoutComments(file.path, file.text));
      return [
        ...faultsOf(file.path, code, attribute, "writes words into an attribute a person reads"),
        ...faultsOf(file.path, code, property, "writes words a person reads into the code"),
        ...faultsOf(file.path, code, assignment, "writes words a person reads into the code"),
      ];
    });
}

export const isScreenCode = (path: string): boolean => screenCode.test(path);
