// What the person typed for a provider's tool: arguments and environment variables. Both reach the
// tool as they are, and win over what ApplyCalm sets itself (ARCHITECTURE §3.3). Only what the
// connection needs stays ApplyCalm's: the mode it speaks to the tool in and its own tool server.
export interface Typed {
  readonly args: readonly string[];
  readonly variables: Readonly<Record<string, string>>;
}
export const NOTHING_TYPED: Typed = { args: [], variables: {} };

/** Whether anything is typed, so the tool can hold more than ApplyCalm's own tools. */
export const isAnyTyped = ({ args, variables }: Typed): boolean =>
  args.length > 0 || Object.keys(variables).length > 0;

const SPACE = /[ \t\n\r\f\v]/u;

/**
 * The arguments in `line`, split as T3 Code's `tokenizeCliArgs` splits them, or null for a line that
 * leaves a quote open.
 */
export function splitArguments(line: string): readonly string[] | null {
  const words: string[] = [];
  let word: string | undefined;
  let quote: string | undefined;
  for (let index = 0; index < line.length; index += 1) {
    const char = line.charAt(index);
    const next = line.charAt(index + 1);
    const escapes = quote === undefined ? /[\s'"]/u : /["\\$`]/u;
    if (char === "\\" && quote !== "'" && next !== "" && escapes.test(next)) {
      word = (word ?? "") + next;
      index += 1;
    } else if (quote === undefined && (char === "'" || char === '"')) {
      quote = char;
      word ??= "";
    } else if (char === quote) quote = undefined;
    else if (quote === undefined && SPACE.test(char)) {
      if (word !== undefined) words.push(word);
      word = undefined;
    } else word = (word ?? "") + char;
  }
  if (quote !== undefined) return null;
  return word === undefined ? words : [...words, word];
}

/**
 * A name the system takes for an environment variable, as T3 Code checks it. An object can't hold a
 * value under `__proto__`, so that one is none here.
 */
export const isVariableName = (name: string) =>
  name !== "__proto__" && /^[a-zA-Z_][a-zA-Z0-9_]*$/u.test(name);

// Windows reads a variable's name without regard to case, and a child gets the first spelling in
// sort order, which upper case is.
const spelled = (name: string, platform: NodeJS.Platform) =>
  platform === "win32" ? name.toUpperCase() : name;

/** Whether `one` and `other` name the same variable on this system. */
export const isSameName = (
  one: string,
  other: string,
  platform: NodeJS.Platform = process.platform,
): boolean => spelled(one, platform) === spelled(other, platform);

/** `env` with the person's variables over it, each in the place of the one with its name. */
export function withVariables(
  env: Readonly<Record<string, string>>,
  variables: Typed["variables"],
  platform: NodeJS.Platform = process.platform,
): Record<string, string> {
  const typed = new Map(
    Object.entries(variables).map(([name, value]) => [spelled(name, platform), value] as const),
  );
  const kept = Object.entries(env).filter(([name]) => !typed.has(spelled(name, platform)));
  return Object.fromEntries([...kept, ...typed]);
}

/** Where the arguments after a `--` start, which name no flag. */
const endOfFlags = (args: readonly string[]) => {
  const end = args.indexOf("--");
  return end < 0 ? args.length : end;
};

/** The arguments before a `--`, after which none is a flag. */
export const flagsOf = (args: readonly string[]): readonly string[] =>
  args.slice(0, endOfFlags(args));

/** Whether `args` hold one of `flags`, alone or as `--flag=value`, before a `--`. */
export const names = (args: readonly string[], ...flags: readonly string[]): boolean =>
  flagsOf(args).some((arg) => flags.some((flag) => arg === flag || arg.startsWith(`${flag}=`)));

/** Arguments of ApplyCalm's own, and the flags of the person's that each gives way to. */
export type GivesWay = readonly [ours: readonly string[], ...to: readonly string[]];

/** What is left of ApplyCalm's arguments beside the person's. */
export const besideTyped = (
  args: readonly string[],
  ours: readonly GivesWay[],
): readonly string[] => ours.flatMap(([own, ...to]) => (names(args, ...to) ? [] : own));

/** Flags of a tool, those that stand alone and those with a value after them. */
export interface Flags {
  readonly alone: readonly string[];
  readonly withValue: readonly string[];
}

// Every tool answers these and ends, so no turn would start.
const ENDS = ["--help", "-h", "--version", "-V"];

/** `args` in two: these flags, each with its value, and the rest. */
export function partedBy(
  args: readonly string[],
  { alone, withValue }: Flags,
): readonly [flags: readonly string[], rest: readonly string[]] {
  const end = endOfFlags(args);
  const isOne = (arg: string, index: number) =>
    index < end &&
    (names([arg], ...alone, ...withValue) || withValue.includes(args[index - 1] ?? ""));
  return [args.filter(isOne), args.filter((arg, index) => !isOne(arg, index))];
}

/** The person's `args` without the flags the connection needs, which stay ApplyCalm's. */
export const withoutConnection = (
  args: readonly string[],
  { alone, withValue }: Flags,
): readonly string[] => partedBy(args, { alone: [...ENDS, ...alone], withValue })[1];
