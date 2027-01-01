// Lines of a read as Playwright writes them, for the tests of what a read shows.
import { elementsOf } from "../src/elements.ts";
import { isPersonsField } from "../src/guard/odd.ts";

export const besideOf = (
  lines: readonly string[],
  ref: string,
  lists?: ReadonlyMap<string, boolean>,
) => elementsOf(lines.join("\n"), lists).get(ref)?.beside;

export const block = (role: string, ...lines: readonly string[]) => [
  `- ${role}:`,
  ...lines.map((line) => `  ${line}`),
];
export const heading = (title: string) => `- heading "${title}" [level=2]`;
export const title = (words: string) => `- heading "${words}" [level=1]`;
export const label = (name: string) => `- generic: ${name}`;
export const field = (name: string) => (name === "" ? "- textbox" : `- textbox "${name}"`);
/** Each field under a line with its name, as a page draws a label. */
export const drawn = (...names: readonly string[]) =>
  names.flatMap((name) => [label(name), field(name)]);
export const yesNo = ['- radio "Yes"', "- text: Yes", '- radio "No"', "- text: No"];

/** The names of the fields and choices of a form of `lines` that only the person fills. */
export function heldIn(lines: readonly string[]): string[] {
  let ref = 0;
  const read = block("generic", ...lines).map((line) =>
    /- (?:textbox|radio|checkbox|button)/.test(line)
      ? line.replace(/^( *- \w+(?: "[^"]*")?)/, `$1 [ref=e${(ref += 1)}]`)
      : line,
  );
  const found = [...elementsOf(read.join("\n")).values()].filter(isPersonsField);
  return found.map((seen) => seen.name);
}
