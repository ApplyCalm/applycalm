// Where a line of an ac_ask_user question or draft parts into a field's names, and what its
// brackets hold. A change here is the owner's to read line by line (AGENTS.md, rule 28).

// "Passport details: Number" names a field under a group, as a form's label does: a colon, or a
// dash or slash with a space each side, parts them where no bracket is open.
const PARTING = /[([{)\]}]|\s*(?::|\s[-‐-―/]\s)\s*/gu;
const OPENS = /^[([{]$/u;
const CLOSES = /^[)\]}]$/u;
const OPENER = new Map([
  [")", "("],
  ["]", "["],
  ["}", "{"],
]);
const BRACKETED = /\([^()]*\)|\[[^[\]]*\]|\{[^{}]*\}/gu;
/** Whether each bracket of `line` closes one of its own kind, as "[ ... )" does not. */
function paired(line: string): boolean {
  const open: string[] = [];
  for (const [mark] of line.matchAll(/[([{)\]}]/gu))
    if (OPENS.test(mark)) open.push(mark);
    else if (open.pop() !== OPENER.get(mark)) return false;
  return open.length === 0;
}

/** Where `line` parts, as the start and end of each parting mark, else with no bracket counted. */
export function cutsOf(line: string, brackets = true): (readonly [number, number])[] {
  const counted = brackets && paired(line);
  const cuts: (readonly [number, number])[] = [];
  let depth = 0;
  for (const found of line.matchAll(PARTING)) {
    const [mark] = found;
    if (OPENS.test(mark)) depth += 1;
    else if (CLOSES.test(mark)) depth -= 1;
    else if (!counted || depth === 0) cuts.push([found.index, found.index + mark.length]);
  }
  return cuts;
}

/** `text` with no bracket and what it holds, however deep. */
export function bareOf(text: string): string {
  let bare = text;
  while (BRACKETED.test(bare)) bare = bare.replaceAll(BRACKETED, " ");
  return bare.replaceAll(/\s+/gu, " ").trim();
}

/** The text inside each bracket of `line`, innermost first, as "Passport details: Number" in "(Passport details: Number)". */
export function insidesOf(line: string): string[] {
  const insides = new Set<string>();
  let rest = line;
  while (BRACKETED.test(rest))
    rest = rest.replaceAll(BRACKETED, (found) => {
      insides.add(found.slice(1, -1));
      return " ";
    });
  return [...insides];
}

/** Where the first bracket of `line` that nothing closes opens, as in "Name: Rana (Passport no". */
export function openAt(line: string): number | undefined {
  const opens: { readonly mark: string; readonly index: number }[] = [];
  for (const { 0: mark, index } of line.matchAll(/[([{)\]}]/gu))
    if (OPENS.test(mark)) opens.push({ mark, index });
    else if (opens.at(-1)?.mark === OPENER.get(mark)) opens.pop();
  return opens[0]?.index;
}
