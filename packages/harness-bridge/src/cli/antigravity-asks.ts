// The cards for what Antigravity asks with the person's own setup (ARCHITECTURE §3.3, "User
// override"). The shapes are those of 1.6.7. The owner reads every change to this file line by line
// (rule 28).
import { isAbsolute } from "node:path";
import type * as acp from "@agentclientprotocol/sdk";
import { Option, Schema } from "effect";
import { type AcpAsks, acpAsks, type AcpCard, type CardOf, choiceCard } from "../acp/asks.ts";
import { editCard, filesCard, placeOf, type Places, textAt, writeCard } from "../acp/file-cards.ts";
import type { AskPerson, HarnessAsk } from "../asks.ts";

const HIDDEN =
  "ApplyCalm can't show the person all that this changes. Name the file by its full path. Change one place of a text file, with a TargetContent that is in the file once and word for word, or write a whole text file.";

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
const readWrite = Schema.decodeUnknownOption(
  Schema.Struct({
    ...aboutFile,
    TargetFile: Schema.String,
    CodeContent: Schema.String,
    // Without it Antigravity writes over no file, so the card at most says more than it does.
    Overwrite: Schema.optionalKey(Schema.Boolean),
    Append: isOff,
  }),
  whole,
);
const readEdit = Schema.decodeUnknownOption(
  Schema.Struct({
    ...aboutFile,
    TargetFile: Schema.String,
    TargetContent: Schema.String,
    ReplacementContent: Schema.String,
    StartLine: Schema.optionalKey(Schema.Number),
    EndLine: Schema.optionalKey(Schema.Number),
    AllowMultiple: isOff,
  }),
  whole,
);
const readTarget = Schema.decodeUnknownOption(Schema.Struct({ TargetFile: Schema.String }));
const readTool = Schema.decodeUnknownOption(
  Schema.Struct({
    ServerName: Schema.String,
    ToolName: Schema.String,
    Arguments: Schema.optionalKey(Schema.Unknown),
  }),
);

const asJson = (value: unknown) =>
  value === undefined || value === null ? {} : { toolGets: JSON.stringify(value, null, 2) };

/** Any other tool, with all that it gets. The title is the only name Antigravity gives it. */
const toolAsk = ({ title, rawInput }: acp.ToolCallUpdate): HarnessAsk => ({
  kind: "server",
  server: "Antigravity",
  builtIn: true,
  ...(title ? { tool: title } : {}),
  message: "",
  ...asJson(rawInput),
});

/** A tool of one of the person's servers, where the call names both. */
function serverAsk(input: unknown): HarnessAsk | undefined {
  const read = Option.getOrUndefined(readTool(input));
  return (
    read && {
      kind: "server",
      server: read.ServerName,
      tool: read.ToolName,
      message: "",
      ...asJson(read.Arguments),
    }
  );
}

function commandAsk(input: unknown): HarnessAsk | undefined {
  const read = Option.getOrUndefined(readCommand(input));
  if (read === undefined || !isAbsolute(read.Cwd)) return undefined;
  const reason = read.toolSummary?.trim() ? { reason: read.toolSummary } : {};
  return { kind: "command", command: read.CommandLine, cwd: read.Cwd, access: [], ...reason };
}

/**
 * The card of a call that changes the file `target`. One with parts this does not know shows them
 * all, where the file's place is clear and as long as the file stays as it is.
 */
function fileCard(call: acp.ToolCallUpdate, target: string): AcpCard | undefined {
  const { rawInput } = call;
  const write = Option.getOrUndefined(readWrite(rawInput));
  if (write) return writeCard(write.TargetFile, write.CodeContent, FULL);
  const edit = Option.getOrUndefined(readEdit(rawInput));
  if (edit) {
    const { TargetFile: path, TargetContent: old, ReplacementContent: now } = edit;
    return editCard({ path, old, now }, FULL);
  }
  const path = placeOf(target, FULL);
  const before = path === undefined ? undefined : textAt(path);
  if (path === undefined || before === undefined) return undefined;
  const change = before === null ? "add" : "update";
  const place = filesCard([{ change, path, diff: "" }], () => textAt(path) === before);
  return place?.stands && { ask: toolAsk(call), stands: place.stands };
}

const antigravityCards: CardOf = (call, { request }) => {
  // Its questions come as requests too, whose choices are its answers and no permission.
  if (call.toolCallId.startsWith("interaction_")) return choiceCard(request) ?? HIDDEN_QUESTION;
  const target = Option.getOrUndefined(readTarget(call.rawInput))?.TargetFile;
  if (target !== undefined) return fileCard(call, target) ?? HIDDEN;
  const ask = commandAsk(call.rawInput) ?? serverAsk(call.rawInput) ?? toolAsk(call);
  return { ask };
};

const HIDDEN_QUESTION =
  "ApplyCalm can't show the person this question. Ask it with choices of different names, or go on without an answer.";

/**
 * Answers what Antigravity asks in one turn. The run's settings let ApplyCalm's own tools go without
 * asking, so each request is for something else.
 */
export const antigravityAsks = (person: AskPerson | undefined): AcpAsks =>
  acpAsks(person, antigravityCards);
