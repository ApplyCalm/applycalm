// What Codex has begun and not ended, in a run with the person's own setup. A request names its
// item alone, so this is where its card gets the words from. It stays in memory, and never goes to
// the history. The shapes are Codex 0.180.0's own.
import { lstatSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { Option, Schema } from "effect";
import type { AskChange } from "../asks.ts";
import type { CodexEvent } from "./client.ts";

const FileUpdate = Schema.Struct({
  path: Schema.String,
  kind: Schema.Struct({
    type: Schema.Literals(["add", "update", "delete"]),
    move_path: Schema.optionalKey(Schema.NullOr(Schema.String)),
  }),
  diff: Schema.String,
});
type FileUpdate = typeof FileUpdate.Type;
const readItem = Schema.decodeUnknownOption(
  Schema.Struct({
    item: Schema.Union([
      Schema.Struct({
        type: Schema.Literal("fileChange"),
        id: Schema.String,
        changes: Schema.Array(FileUpdate),
      }),
      Schema.Struct({
        type: Schema.Literal("commandExecution"),
        id: Schema.String,
        command: Schema.String,
      }),
    ]),
  }),
);

/** Every line of `text` after `mark`, as a diff marks a line that comes or goes. */
export const marked = (mark: string, text: string) =>
  text === ""
    ? ""
    : text
        .replace(/\n$/, "")
        .split("\n")
        .map((line) => `${mark}${line}`)
        .join("\n");

/** The text a change writes, or nothing when Codex gives no text for a file it stays in. */
function diffOf({ kind, diff }: FileUpdate): string | undefined {
  if (kind.type === "add") return marked("+", diff);
  if (kind.type === "delete") return marked("-", diff);
  const moved = kind.move_path ?? undefined;
  // Codex ends the diff of a file it moves with this line, and the card names both places.
  const tail = `\n\nMoved to: ${moved}`;
  const text = moved !== undefined && diff.endsWith(tail) ? diff.slice(0, -tail.length) : diff;
  return moved === undefined && text.trim() === "" ? undefined : text.replace(/\n$/, "");
}

/** The changes of an item as the person can judge them, or nothing when one shows no text. */
function changesOf(updates: readonly FileUpdate[]): readonly AskChange[] | undefined {
  const changes = updates.flatMap((update) => {
    const diff = diffOf(update);
    const { path, kind } = update;
    const moved = typeof kind.move_path === "string" ? { movedTo: kind.move_path } : {};
    return diff === undefined ? [] : [{ change: kind.type, path, ...moved, diff }];
  });
  return changes.length === updates.length && changes.length > 0 ? changes : undefined;
}

const isMissing = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/** Where `path` leads, past every link on the way. The part that does not exist yet stays. */
function placeOf(path: string): string {
  try {
    return realpathSync.native(path);
  } catch (error) {
    if (!isMissing(error) || dirname(path) === path) throw error;
    return nameIn(path);
  }
}

/** `path` in the folder it leads to, where a link of that name is itself what changes. */
const nameIn = (path: string): string => join(placeOf(dirname(path)), basename(path));

/** `change` at the places Codex reaches, as a path can lead away from where it seems to go. */
function reached({ movedTo, ...change }: AskChange): AskChange {
  const stays = change.change === "update" && movedTo === undefined;
  const path = stays ? placeOf(change.path) : nameIn(change.path);
  return { ...change, path, ...(movedTo === undefined ? {} : { movedTo: nameIn(movedTo) }) };
}

/** What stands at `path`, which changes when the file there does. */
function seenAt(path: string) {
  const seen = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  return seen && [seen.ino, seen.size, seen.mtimeNs];
}

/**
 * The changes at the places they reach and the files they take away, or nothing when one has a
 * place nobody can tell. Nor does it take one that puts a file where one stands: Codex writes over
 * it and calls that a new file or a move, so the card could not say what is lost.
 */
function lookAt(changes: readonly AskChange[]) {
  const paths = changes.flatMap(({ path, movedTo }) => [path, ...(movedTo ? [movedTo] : [])]);
  // Windows signs in to another computer to look up a path that starts with two slashes.
  if (paths.some((path) => !isAbsolute(path) || /^[\\/]{2}/u.test(path))) return undefined;
  try {
    const places = changes.map(reached);
    const written = places.map(({ change, path, movedTo }) => (change === "add" ? path : movedTo));
    if (written.some((path) => path !== undefined && seenAt(path) !== undefined)) return undefined;
    const gone = places.filter(({ change }) => change === "delete").map(({ path }) => seenAt(path));
    return { places, gone };
  } catch {
    // A folder that cannot be looked into may hold a file, or lead anywhere.
    return undefined;
  }
}

/** Changes as their card names them, and whether a yes still does what it says. */
export interface Judged {
  readonly changes: readonly AskChange[];
  readonly stands: () => boolean;
}

/** `changes` for their card, or nothing when the person could not judge what a yes does. */
export function judged(changes: readonly AskChange[]): Judged | undefined {
  const first = lookAt(changes);
  if (first === undefined) return undefined;
  return { changes: first.places, stands: () => isDeepStrictEqual(lookAt(changes), first) };
}

/** What is at work, by the item each request names. */
export interface AtWork {
  readonly files: ReadonlyMap<string, readonly AskChange[]>;
  readonly commands: ReadonlyMap<string, string>;
}

/** What Codex has at work, kept from the start of each item to its end. */
export function makeAtWork(): AtWork & { readonly heard: (event: CodexEvent) => void } {
  const files = new Map<string, readonly AskChange[]>();
  const commands = new Map<string, string>();
  return {
    files,
    commands,
    heard: ({ method, params }) => {
      if (method !== "item/started" && method !== "item/completed") return;
      const item = Option.getOrUndefined(readItem(params))?.item;
      if (item === undefined) return;
      files.delete(item.id);
      commands.delete(item.id);
      if (method === "item/completed") return;
      if (item.type === "commandExecution") commands.set(item.id, item.command);
      else {
        const changes = changesOf(item.changes);
        if (changes !== undefined) files.set(item.id, changes);
      }
    },
  };
}
