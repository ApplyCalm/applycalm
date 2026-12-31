// The files a call of OpenCode changes, as the person reads them on a card. The shapes are those of
// 2.7.0. The owner reads every change to this file line by line (rule 28).
import type * as acp from "@agentclientprotocol/sdk";
import { Option, Schema } from "effect";
import type { AcpCard } from "../acp/asks.ts";
import {
  between,
  editCard,
  filesCard,
  placeOf,
  type Places,
  textAt,
  writeCard,
} from "../acp/file-cards.ts";
import type { AskChange } from "../asks.ts";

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

/** An edit of one place. OpenCode also takes words that only come close to those of the file. */
function editOf(input: unknown, places: Places): AcpCard | undefined {
  const read = Option.getOrUndefined(readEdit(input));
  return read && editCard({ path: read.path, old: read.oldString, now: read.newString }, places);
}

function writeOf(input: unknown, places: Places): AcpCard | undefined {
  const read = Option.getOrUndefined(readWrite(input));
  return read && writeCard(read.path, read.content, places);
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
  if (call.name === "edit") return editOf(call.rawInput, places) ?? HIDDEN;
  if (call.name === "write") return writeOf(call.rawInput, places) ?? HIDDEN;
  return call.name === "patch" ? (patchCard(call, places) ?? HIDDEN_PATCH) : undefined;
}
