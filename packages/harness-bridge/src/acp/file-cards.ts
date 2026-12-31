// The files a call of the person's own setup changes, as they read them on a card, whichever agent
// makes it (ARCHITECTURE §3.3, "User override"). The owner reads every change to this file line by
// line (rule 28).
import { closeSync, constants, fstatSync, openSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import type { AskChange } from "../asks.ts";
import { judged, marked } from "../codex/at-work.ts";
import type { AcpCard } from "./asks.ts";

/**
 * Where a call starts from: its folder, where that is known, and the home that `~` stands for. Both
 * are empty for an agent that takes full paths alone.
 */
export interface Places {
  readonly cwd?: string;
  readonly home: string;
}

// Grok drops these from both ends of a path, and so reaches another file than the one it names.
const DROPPED = /^[\p{White_Space}"']|[\p{White_Space}"']$/u;

/**
 * Whether `path` can lead elsewhere than it seems. OpenCode can read `name:/path` as a place on
 * another computer. On Windows `\Users`, `D:a.txt`, `/c/` and `\\name` don't say a disk of this one
 * for sure, and only there `~\` is the home.
 */
export const isUnclear = (path: string, platform: NodeJS.Platform = process.platform) =>
  DROPPED.test(path) ||
  (platform === "win32" ? /^(?:[\\/]|(?![A-Za-z]:[\\/])[^\\/]+:)/u : /^(?:[^/]+:|~\\)/u).test(path);

/** The place an agent reaches for `path`, or nothing where ApplyCalm can't tell. */
export function placeOf(path: string, { cwd, home }: Places): string | undefined {
  if (isUnclear(path)) return undefined;
  if (/^~(?:$|[\\/])/u.test(path)) return isAbsolute(home) ? join(home, path.slice(1)) : undefined;
  if (isAbsolute(path)) return resolve(path);
  return cwd === undefined ? undefined : resolve(cwd, path);
}

const linesOf = (text: string) => (text === "" ? [] : text.replace(/\n$/, "").split("\n"));

/** The lines that go and come, without those that both texts start and end with. */
export function between(before: string, after: string): string {
  const [old, now] = [linesOf(before), linesOf(after)];
  const most = Math.min(old.length, now.length);
  let start = 0;
  while (start < most && old[start] === now[start]) start += 1;
  let end = 0;
  while (end < most - start && old.at(-1 - end) === now.at(-1 - end)) end += 1;
  const changed = (lines: readonly string[], mark: string) =>
    lines.slice(start, lines.length - end).map((line) => `${mark}${line}`);
  return [...changed(old, "-"), ...changed(now, "+")].join("\n");
}

/** The card of `changes`, whose yes holds while each file stands and `same` agrees. */
export function filesCard(changes: readonly AskChange[], same = () => true): AcpCard | undefined {
  const card = judged(changes);
  if (card === undefined) return undefined;
  const { changes: shown, stands } = card;
  return { ask: { kind: "files", changes: shown }, stands: () => stands() && same() };
}

const LONGEST = 1_000_000;
const isMissing = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/** The text of an open file, which is the one its size and kind are of, whatever takes its place. */
function textOf(file: number): string | undefined {
  const seen = fstatSync(file);
  if (!seen.isFile() || seen.size > LONGEST) return undefined;
  const text = new TextDecoder("utf-8", { fatal: true }).decode(readFileSync(file));
  return text.includes("\0") ? undefined : text;
}

/** The text of the file at `path`, null where there is none, or nothing for one no card can show. */
export function textAt(path: string): string | null | undefined {
  try {
    // A pipe would keep the app waiting for someone to write to it. Windows has no such flag.
    const file = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    try {
      return textOf(file);
    } finally {
      closeSync(file);
    }
  } catch (error) {
    return isMissing(error) ? null : undefined;
  }
}

/** The card for the file at `path`, whose text `now` makes of the one it has, null where none is. */
export function changedCard(
  path: string | undefined,
  now: (before: string | null) => string | undefined,
): AcpCard | undefined {
  const before = path === undefined ? undefined : textAt(path);
  if (path === undefined || before === undefined) return undefined;
  const after = now(before);
  if (after === undefined) return undefined;
  if (before === null) return filesCard([{ change: "add", path, diff: marked("+", after) }]);
  const diff = between(before, after);
  return filesCard([{ change: "update", path, diff }], () => textAt(path) === before);
}

/** A whole file, whose card shows what it loses where one stands. */
export const writeCard = (path: string, text: string, places: Places): AcpCard | undefined =>
  changedCard(placeOf(path, places), () => text);

/** Text put after what the file has, on a line of its own. */
export const appendCard = (path: string, text: string, places: Places): AcpCard | undefined =>
  changedCard(placeOf(path, places), (before) =>
    before === null ? undefined : before + (/(?:^|\n)$/u.test(before) ? "" : "\n") + text,
  );

/** A file that goes, with every line it has. */
export function deleteCard(path: string, places: Places): AcpCard | undefined {
  const at = placeOf(path, places);
  const before = at === undefined ? undefined : textAt(at);
  if (at === undefined || typeof before !== "string") return undefined;
  const change = { change: "delete", path: at, diff: marked("-", before) } as const;
  return filesCard([change], () => textAt(at) === before);
}

/** The words that go from a file and those that come in their place. */
export interface Words {
  readonly old: string;
  readonly now: string;
}
export interface Edit extends Words {
  readonly path: string;
}

/** Whether one place alone in `text` has these words, as an agent can change every one that does. */
export const isOnce = (text: string, words: string) =>
  words !== "" && text.split(words).length === 2;

/**
 * `text` with each of `edits` made. An agent looks for the words of one either in the file as it was
 * or as the edits before have left it, so they have to be in one place both ways.
 */
function editedBy(text: string, edits: readonly Words[]): string | undefined {
  let after = text;
  for (const { old, now } of edits) {
    if (!isOnce(text, old) || !isOnce(after, old)) return undefined;
    if (old === now || /\r/u.test(old + now)) return undefined;
    after = after.split(old).join(now);
  }
  return after;
}

/**
 * The edits of one file, by the whole lines they change. An agent can look for the words with each
 * line break as one character, take words that only come close to those of the file, and with a `\r`
 * change line breaks alone. None of that would show here.
 */
export function editsCard(
  path: string,
  edits: readonly Words[],
  places: Places,
): AcpCard | undefined {
  const at = placeOf(path, places);
  const before = at === undefined ? undefined : textAt(at);
  if (at === undefined || typeof before !== "string") return undefined;
  const seen = before.replaceAll("\r\n", "\n");
  const after = editedBy(seen, edits);
  if (after === undefined) return undefined;
  const diff = between(seen, after);
  return filesCard([{ change: "update", path: at, diff }], () => textAt(at) === before);
}

export const editCard = ({ path, ...words }: Edit, places: Places): AcpCard | undefined =>
  editsCard(path, [words], places);
