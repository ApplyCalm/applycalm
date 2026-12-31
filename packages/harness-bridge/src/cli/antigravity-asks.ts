// The cards for what Antigravity asks with the person's own setup (ARCHITECTURE §3.3, "User
// override"). The shapes are those of 1.6.7. The owner reads every change to this file line by line
// (rule 28).
import { isAbsolute } from "node:path";
import type * as acp from "@agentclientprotocol/sdk";
import { Option, Schema } from "effect";
import {
  type AcpAsks,
  acpAsks,
  type AcpCard,
  type CardOf,
  choiceCard,
  type Told,
} from "../acp/asks.ts";
import {
  changedCard,
  editCard,
  filesCard,
  placeOf,
  type Places,
  textAt,
  writeCard,
} from "../acp/file-cards.ts";
import type { AskPerson, HarnessAsk } from "../asks.ts";

const HIDDEN =
  "ApplyCalm can't show the person all that this changes. Name the file by its full path. Change one place of a text file, with words to replace that are in the file once and word for word, or write a whole text file.";

const UNSAID =
  "ApplyCalm can't show the person this step, as the request for it does not say what it does. Go on without it.";

// Antigravity's own title for a tool of a server. Such a tool gets what the model writes, which can
// have the parts of any other call. Before 1.5.8 "Running" named no server.
const OF_SERVER = /^(?:Run mcp_|Running |MCP Tool )/u;
// The one call whose input names a server and its tool. Its title names the tool as well.
const BY_NAME = /^MCP Tool (?<tool>.+?)\??$/u;

// Antigravity's tools take full paths alone.
const FULL: Places = { home: "" };

// Words the model adds to a call, which change nothing it does.
const about = {
  toolSummary: Schema.optionalKey(Schema.String),
  toolAction: Schema.optionalKey(Schema.String),
};
const aboutFile = {
  ...about,
  Description: Schema.optionalKey(Schema.String),
  Instruction: Schema.optionalKey(Schema.String),
};
const isOff = Schema.optionalKey(Schema.Literal(false));
// A part these do not know could change what a yes does, so the card shows the whole input then.
const whole = { onExcessProperty: "error" } as const;
const readCommand = Schema.decodeUnknownOption(
  Schema.Struct({
    ...about,
    CommandLine: Schema.String,
    Cwd: Schema.String,
    WaitMsBeforeAsync: Schema.optionalKey(Schema.Number),
    IsDaemon: isOff,
  }),
  whole,
);
// What 1.6.7 calls the parts of a change, by the names they had before.
const NOW = new Map([
  ["TargetFile", "Path"],
  ["CodeContent", "Content"],
  ["TargetContent", "Target"],
  ["ReplacementContent", "Replacement"],
  ["ReplacementChunks", "Edits"],
]);
const readParts = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Unknown));
const readWrite = Schema.decodeUnknownOption(
  Schema.Struct({
    ...aboutFile,
    Path: Schema.String,
    Content: Schema.String,
    // Without it Antigravity writes over no file, so the card at most says more than it does.
    Overwrite: Schema.optionalKey(Schema.Boolean),
    Append: isOff,
  }),
  whole,
);
const readAppend = Schema.decodeUnknownOption(
  Schema.Struct({
    ...aboutFile,
    Path: Schema.String,
    Content: Schema.String,
    Overwrite: isOff,
    Append: Schema.Literal(true),
  }),
  whole,
);
const readEdit = Schema.decodeUnknownOption(
  Schema.Struct({
    ...aboutFile,
    Path: Schema.String,
    Target: Schema.String,
    Replacement: Schema.String,
    StartLine: Schema.optionalKey(Schema.Number),
    EndLine: Schema.optionalKey(Schema.Number),
    AllowMultiple: isOff,
  }),
  whole,
);
// An edit of every place that has its words says nowhere how many those are.
const readChange = Schema.decodeUnknownOption(
  Schema.Struct({
    Path: Schema.String,
    AllowMultiple: isOff,
    Edits: Schema.optionalKey(Schema.Array(Schema.Struct({ AllowMultiple: isOff }))),
  }),
);
const readTool = Schema.decodeUnknownOption(
  Schema.Struct({
    ...about,
    ServerName: Schema.String,
    ToolName: Schema.String,
    Arguments: Schema.optionalKey(Schema.Unknown),
  }),
  whole,
);

const isEmpty = (value: unknown) =>
  value === undefined ||
  value === null ||
  (typeof value === "object" && Object.keys(value).length === 0);

/** What is known of a call, from its request or from what Antigravity said of it before. */
const knownOf = (call: acp.ToolCallUpdate, told: Told): Told => ({
  title: call.title ?? told.title,
  kind: call.kind ?? told.kind,
  rawInput: isEmpty(call.rawInput) ? (told.rawInput ?? call.rawInput) : call.rawInput,
});

const asJson = (value: unknown) =>
  value === undefined || value === null
    ? ({ note: "inputUnsaid" } as const)
    : { toolGets: JSON.stringify(value, null, 2) };

/** Any other tool, with all that it gets. The title is the only name Antigravity gives it. */
const toolAsk = ({ title, rawInput }: Told): HarnessAsk => ({
  kind: "server",
  server: "Antigravity",
  builtIn: true,
  ...(title ? { tool: title } : {}),
  message: "",
  ...asJson(rawInput),
});

/** A tool of one of the person's servers, where the call names both and its title agrees. */
function serverAsk(title: string, input: unknown): HarnessAsk | undefined {
  const read = Option.getOrUndefined(readTool(input));
  if (read === undefined || read.ToolName !== BY_NAME.exec(title)?.groups?.["tool"])
    return undefined;
  const { ServerName: server, ToolName: tool, Arguments: gets } = read;
  return { kind: "server", server, tool, message: "", ...asJson(gets ?? {}) };
}

function commandAsk(input: unknown): HarnessAsk | undefined {
  const read = Option.getOrUndefined(readCommand(input));
  if (read === undefined || !isAbsolute(read.Cwd)) return undefined;
  const reason = read.toolSummary?.trim() ? { reason: read.toolSummary } : {};
  return { kind: "command", command: read.CommandLine, cwd: read.Cwd, access: [], ...reason };
}

const given = (input: unknown) => Object.entries(Option.getOrElse(readParts(input), () => ({})));
const nameNow = (name: string) => NOW.get(name) ?? name;
const isPath = (name: string) => nameNow(name) === "Path";

/** The parts of a change by the names of 1.6.7, or nothing where two of them say the same thing. */
function partsOf(input: unknown): Record<string, unknown> | undefined {
  const all = given(input);
  const parts = Object.fromEntries(all.map(([name, value]) => [nameNow(name), value]));
  return Object.keys(parts).length === all.length ? parts : undefined;
}

/** Text put at the end of a file, or nothing where Antigravity could put it on the last line. */
const addedCard = (path: string, text: string) =>
  changedCard(placeOf(path, FULL), (before) =>
    before === null || /(?:^|\n)$/u.test(before) ? (before ?? "") + text : undefined,
  );

/** All that a change of the file `target` gets, with the place of the file and as long as it stands. */
function wholeCard(call: Told, target: string): AcpCard | undefined {
  const path = placeOf(target, FULL);
  const before = path === undefined ? undefined : textAt(path);
  if (path === undefined || before === undefined) return undefined;
  const change = before === null ? "add" : "update";
  const place = filesCard([{ change, path, diff: "" }], () => textAt(path) === before);
  const at = place?.ask.kind === "files" ? place.ask.changes[0]?.path : undefined;
  if (at === undefined || place?.stands === undefined) return undefined;
  const shown = given(call.rawInput).map(([name, value]) => [name, isPath(name) ? at : value]);
  return { ask: toolAsk({ ...call, rawInput: Object.fromEntries(shown) }), stands: place.stands };
}

/** The card of a call that changes a file. One with parts this does not know shows them all. */
function fileCard(call: Told): AcpCard | undefined {
  const parts = partsOf(call.rawInput);
  const known = Option.getOrUndefined(readChange(parts));
  if (known === undefined) return undefined;
  const write = Option.getOrUndefined(readWrite(parts));
  if (write) return writeCard(write.Path, write.Content, FULL);
  const edit = Option.getOrUndefined(readEdit(parts));
  if (edit) return editCard({ path: edit.Path, old: edit.Target, now: edit.Replacement }, FULL);
  const more = Option.getOrUndefined(readAppend(parts));
  return (more && addedCard(more.Path, more.Content)) ?? wholeCard(call, known.Path);
}

const antigravityCards: CardOf = (asked, { request, told }) => {
  // Its questions come as requests too, whose choices are its answers and no permission.
  if (asked.toolCallId.startsWith("interaction_"))
    return choiceCard(request) ?? { unasked: HIDDEN_QUESTION };
  const call = knownOf(asked, told);
  const { title = "", kind, rawInput } = call;
  if (OF_SERVER.test(title)) return { ask: serverAsk(title, rawInput) ?? toolAsk(call) };
  // The words of a title are too few for a person to judge a command or a change by.
  const acts = title === "" || kind === "execute" || kind === "edit" || kind === "delete";
  if (acts && isEmpty(rawInput)) return UNSAID;
  const namesFile = given(rawInput).some(([name]) => isPath(name));
  if (kind === "edit" && namesFile) return fileCard(call) ?? HIDDEN;
  return { ask: (kind === "execute" ? commandAsk(rawInput) : undefined) ?? toolAsk(call) };
};

const HIDDEN_QUESTION =
  "ApplyCalm can't show the person this question. Ask it with choices of different names, or go on without an answer.";

/**
 * Answers what Antigravity asks in one turn. The run's settings let ApplyCalm's own tools go without
 * asking, so each request is for something else.
 */
export const antigravityAsks = (person: AskPerson | undefined): AcpAsks =>
  acpAsks(person, antigravityCards);
