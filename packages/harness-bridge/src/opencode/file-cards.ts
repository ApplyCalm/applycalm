// The files a call of OpenCode changes, as the person reads them on a card. The shapes are those of
// 2.7.0. The owner reads every change to this file line by line (rule 28).
import { closeSync, constants, fstatSync, openSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import type * as acp from "@agentclientprotocol/sdk";
import { Option, Schema } from "effect";
import type { AcpCard } from "../acp/asks.ts";
import type { AskChange } from "../asks.ts";
import { judged, marked } from "../codex/at-work.ts";

/** Where a call starts from: its folder, where that is known, and the home that `~` stands for. */
export interface Places {
  readonly cwd?: string;
  readonly home: string;
}

const HIDDEN =
  "ApplyCalm can't show the person all that this changes. Name the file by its full path. Change one place of a text file with edit, by path, oldString and newString alone, with an oldString that is in the file once and word for word, or write a whole text file.";

const HIDDEN_PATCH =
  "ApplyCalm can't show the person all that this patch changes. Name each file by its full path, change text files alone, and add or move no file to where one stands.";

// A part these do not know could change what a yes does.
const whole = { onExcessProperty: "error" } as const;
const readEdit = Schema.decodeUnknownOption(
  Schema.Struct({
    path: Schema.String,
    oldString: Schema.NonEmptyString,
    newString: Schema.String,
    replaceAll: Schema.optionalKey(Schema.Literal(false)),
  }),
  whole,
);
const readWrite = Schema.decodeUnknownOption(
  Schema.Struct({ path: Schema.String, content: Schema.String }),
  whole,
);
const readPatch = Schema.decodeUnknownOption(Schema.Struct({ patchText: Schema.String }), whole);

/**
 * Whether `path` can lead elsewhere than it seems. OpenCode can read `name:/path` as a place on
 * another computer. On Windows `\Users`, `D:a.txt`, `/c/` and `\\name` don't say a disk of this one
 * for sure, and only there `~\` is the home.
 */
export const isUnclear = (path: string, platform: NodeJS.Platform = process.platform) =>
  (platform === "win32" ? /^(?:[\\/]|(?![A-Za-z]:[\\/])[^\\/]+:)/u : /^(?:[^/]+:|~\\)/u).test(path);

/** The place OpenCode reaches for `path`, or nothing where ApplyCalm can't tell. */
export function placeOf(path: string, { cwd, home }: Places): string | undefined {
  if (isUnclear(path)) return undefined;
  if (/^~(?:$|[\\/])/u.test(path)) return isAbsolute(home) ? join(home, path.slice(1)) : undefined;
  if (isAbsolute(path)) return resolve(path);
  return cwd === undefined ? undefined : resolve(cwd, path);
}

const linesOf = (text: string) => (text === "" ? [] : text.replace(/\n$/, "").split("\n"));

/** The lines that go and come, without those that both texts start and end with. */
function between(before: string, after: string): string {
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
function filesCard(changes: readonly AskChange[], same = () => true): AcpCard | undefined {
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
function textAt(path: string): string | null | undefined {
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

/**
 * An edit, by the whole lines it changes. OpenCode looks for the words with each line break as one
 * character. It also takes words that only come close to those of the file, and with a `\r` it can
 * change line breaks alone. Neither would show here.
 */
function editCard(input: unknown, places: Places): AcpCard | undefined {
  const read = Option.getOrUndefined(readEdit(input));
  const path = read && placeOf(read.path, places);
  const before = path === undefined ? undefined : textAt(path);
  if (read === undefined || path === undefined || typeof before !== "string") return undefined;
  const { oldString, newString } = read;
  const seen = before.replaceAll("\r\n", "\n");
  const parts = seen.split(oldString);
  if (parts.length !== 2 || oldString === newString || /\r/u.test(oldString + newString))
    return undefined;
  const diff = between(seen, parts.join(newString));
  return filesCard([{ change: "update", path, diff }], () => textAt(path) === before);
}

/** A whole file, whose card shows what it loses where one stands. */
function writeCard(input: unknown, places: Places): AcpCard | undefined {
  const read = Option.getOrUndefined(readWrite(input));
  const path = read && placeOf(read.path, places);
  const before = path === undefined ? undefined : textAt(path);
  if (read === undefined || path === undefined || before === undefined) return undefined;
  if (before === null) return filesCard([{ change: "add", path, diff: marked("+", read.content) }]);
  const diff = between(before, read.content);
  return filesCard([{ change: "update", path, diff }], () => textAt(path) === before);
}

const HEADER = /^\*\*\* (?:(Add|Update|Delete) File|(Move) to): (.+)$/u;
const KINDS = { Add: "add", Update: "update", Delete: "delete" } as const;
const isKind = (word: string): word is keyof typeof KINDS => Object.hasOwn(KINDS, word);

/** The files a patch names, in its order. */
function filesOf(patch: string, places: Places): Omit<AskChange, "diff">[] | undefined {
  const files: Omit<AskChange, "diff">[] = [];
  for (const line of patch.split("\n")) {
    const [, word = "", move, name = ""] = HEADER.exec(line.trimEnd()) ?? [];
    if (name === "") continue;
    const path = placeOf(name, places);
    if (path === undefined) return undefined;
    const last = files.at(-1);
    if (move === undefined && isKind(word)) files.push({ change: KINDS[word], path });
    else if (last?.change === "update") files.splice(-1, 1, { ...last, movedTo: path });
    else return undefined;
  }
  return files;
}

/**
 * A patch, by the texts OpenCode worked out from it, which it writes whole. So the files have to
 * hold what it read until the yes. The texts leave out that a file is deleted or moved, so the patch
 * itself says that, and the two have to name the same files in the same order.
 */
function patchCard({ rawInput, content }: acp.ToolCallUpdate, places: Places) {
  const read = Option.getOrUndefined(readPatch(rawInput));
  const files = read && filesOf(read.patchText, places);
  const texts = (content ?? []).filter((part) => part.type === "diff");
  if (files === undefined || files.length === 0 || files.length !== texts.length) return undefined;
  const olds = texts.map(({ oldText }) => oldText?.replace(/^\u{FEFF}/u, "") ?? null);
  const same = () => files.every(({ path }, index) => textAt(path) === olds[index]);
  if (!same()) return undefined;
  const changes = files.flatMap((file, index) => {
    const text = texts[index];
    if (text === undefined || text.path !== (file.movedTo ?? file.path)) return [];
    return [{ ...file, diff: between(text.oldText ?? "", text.newText) }];
  });
  return changes.length === files.length ? filesCard(changes, same) : undefined;
}

/** The card of a call that changes files, or nothing for any other. */
export function fileCard(call: acp.ToolCallUpdate, places: Places): AcpCard | string | undefined {
  if (call.name === "edit") return editCard(call.rawInput, places) ?? HIDDEN;
  if (call.name === "write") return writeCard(call.rawInput, places) ?? HIDDEN;
  return call.name === "patch" ? (patchCard(call, places) ?? HIDDEN_PATCH) : undefined;
}
