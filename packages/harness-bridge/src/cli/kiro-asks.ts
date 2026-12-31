// The cards for what Kiro asks with the person's own setup (ARCHITECTURE §3.3, "User override"). The
// shapes are those of 2.37.1. The owner reads every change to this file line by line (rule 28).
import { Option, Schema } from "effect";
import {
  type AcpAsks,
  acpAsks,
  type AcpCard,
  answerTo,
  areChoices,
  type Around,
  type CardOf,
  choiceCard,
} from "../acp/asks.ts";
import {
  appendCard,
  deleteCard,
  editCard,
  placeOf,
  type Places,
  writeCard,
} from "../acp/file-cards.ts";
import type { AskPerson, HarnessAsk } from "../asks.ts";

const HIDDEN =
  "ApplyCalm can't show the person all that this changes. Name the file by its full path. Change one place of a text file with str_replace, with an oldStr that is in the file once and word for word, write a whole text file with fs_write, add to one with fs_append or delete one with delete_file.";

// Kiro's own words for a request. They come from its settings and tools, never from the model.
const readMeta = Schema.decodeUnknownOption(
  Schema.Struct({
    kiro: Schema.Struct({
      type: Schema.optionalKey(Schema.String),
      toolId: Schema.optionalKey(Schema.String),
      command: Schema.optionalKey(Schema.String),
      hookName: Schema.optionalKey(Schema.String),
      consent: Schema.optionalKey(
        Schema.Struct({ capability: Schema.String, resource: Schema.String }),
      ),
      files: Schema.optionalKey(Schema.Unknown),
    }),
  }),
);
const readFiles = Schema.decodeUnknownOption(
  Schema.Array(Schema.Struct({ path: Schema.String, toolCallId: Schema.String })),
);

// What a hook of the person's or Kiro's own check wants to know, and of which tool. The title has
// only its first words.
const Asks = Schema.Struct({
  question: Schema.optionalKey(Schema.String),
  reason: Schema.optionalKey(Schema.String),
  toolName: Schema.optionalKey(Schema.String),
  hookName: Schema.optionalKey(Schema.String),
  blockedProperties: Schema.optionalKey(Schema.Array(Schema.String)),
});
const readAsks = Schema.decodeUnknownOption(
  Schema.Struct({
    kiro: Schema.Struct({
      hookAsk: Schema.optionalKey(Asks),
      hookConfirm: Schema.optionalKey(Asks),
      safetyOverride: Schema.optionalKey(Asks),
    }),
  }),
);

// A part these do not know could change what a yes does.
const whole = { onExcessProperty: "error" } as const;
const words = Schema.optionalKey(Schema.NullOr(Schema.String));
const readCommand = Schema.decodeUnknownOption(
  Schema.Struct({
    command: Schema.String,
    description: words,
    cwd: words,
    run_in_background: Schema.optionalKey(Schema.Literal(false)),
    timeout: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  }),
  whole,
);
const readText = Schema.decodeUnknownOption(
  Schema.Struct({ path: Schema.String, text: Schema.String }),
  whole,
);
const readReplace = Schema.decodeUnknownOption(
  Schema.Struct({
    path: Schema.String,
    oldStr: Schema.String,
    newStr: Schema.String,
    replace_all: Schema.optionalKey(Schema.Literal(false)),
  }),
  whole,
);
const readDelete = Schema.decodeUnknownOption(
  Schema.Struct({ targetFile: Schema.String, explanation: words }),
  whole,
);
const readFetch = Schema.decodeUnknownOption(Schema.Struct({ url: Schema.String }));
// Kiro's own way to a server's tool. A tool called without it gets its input as it is.
const readTool = Schema.decodeUnknownOption(
  Schema.Struct({ tool_id: Schema.String, arguments: Schema.Unknown }),
  whole,
);

const UNREAD =
  "ApplyCalm can't show the person this step, as the request for it has a part that ApplyCalm does not know. Go on without it.";

const HIDDEN_QUESTION =
  "ApplyCalm can't show the person this question. Ask it with choices of different names, or go on without an answer.";

const asJson = (value: unknown) =>
  value === undefined || value === null
    ? ({ note: "inputUnsaid" } as const)
    : { toolGets: JSON.stringify(value, null, 2) };

/** One of Kiro's own tools, with all that it gets. */
const toolAsk = (tool: string | undefined, gets: unknown): HarnessAsk => ({
  kind: "server",
  server: "Kiro",
  builtIn: true,
  ...(tool === undefined ? {} : { tool }),
  message: "",
  ...asJson(gets),
});

/** The card of a call that changes files, or nothing where the person could not judge it. */
function fileCard(tool: string | undefined, input: unknown, places: Places): AcpCard | undefined {
  if (tool === "str_replace") {
    const read = Option.getOrUndefined(readReplace(input));
    return read && editCard({ path: read.path, old: read.oldStr, now: read.newStr }, places);
  }
  if (tool === "delete_file") {
    const read = Option.getOrUndefined(readDelete(input));
    return read && deleteCard(read.targetFile, places);
  }
  const read = Option.getOrUndefined(readText(input));
  if (read === undefined) return undefined;
  if (tool === "fs_append") return appendCard(read.path, read.text, places);
  return tool === "fs_write" ? writeCard(read.path, read.text, places) : undefined;
}

/**
 * A command, whose card shows the whole call. Kiro asks for one again by its folder, and then names
 * no command. The one it names is what runs, so the call has to hold the same.
 */
function commandCard(input: unknown, named: string | undefined, cwd: string): AcpCard | undefined {
  const read = Option.getOrUndefined(readCommand(input));
  if (read === undefined || (named !== undefined && named !== read.command)) return undefined;
  const reason = read.description?.trim() ? { reason: read.description } : {};
  // Kiro's `~` leads to a place nobody here knows.
  const place = read.cwd?.trim() ? placeOf(read.cwd, { cwd, home: "" }) : cwd;
  if (place === undefined) return undefined;
  const ask = {
    kind: "command",
    command: read.command,
    cwd: place,
    access: [],
    ...reason,
  } as const;
  return { ask, wholeCall: true };
}

/** What a server's tool gets, which Kiro's own way to it wraps with the tool's name. */
function toolGets(resource: string, input: unknown) {
  const called = Option.getOrUndefined(readTool(input));
  return called?.tool_id === resource.replace("/", "::") ? called.arguments : input;
}

/** A tool of a server, or nothing for ApplyCalm's own, which ask the person themselves. */
function serverCard(resource: string, gets: unknown, ours: string): AcpCard | undefined {
  if (resource.startsWith(`${ours}/ac_`)) return undefined;
  const at = resource.indexOf("/");
  return {
    ask: {
      kind: "server",
      server: at < 0 ? resource : resource.slice(0, at),
      ...(at < 0 ? {} : { tool: resource.slice(at + 1) }),
      message: "",
      ...asJson(gets),
    },
  };
}

/**
 * The end of a turn, where Kiro asks for all of its changes once more. The person said yes to each
 * by its card, but not to one their own rules let through. A no takes all of them back.
 */
function reviewCard(listed: unknown, title: string, { wasAllowed }: Around) {
  const files = Option.getOrUndefined(readFiles(listed));
  if (files !== undefined && files.length > 0 && files.every((file) => wasAllowed(file.toolCallId)))
    return undefined;
  const paths = files && [...new Set(files.map(({ path }) => path))];
  return { ask: { ...toolAsk(title, paths ?? listed), note: "undoesTurn" } as const };
}

/** A question of a hook or of Kiro itself, under the name of the tool or the hook it is about. */
function questionCard({ request, told: { _meta: meta } }: Around) {
  const asks = Option.getOrUndefined(readAsks(meta))?.kiro;
  const said = asks?.hookAsk ?? asks?.hookConfirm ?? asks?.safetyOverride;
  const why = said?.question ?? said?.reason ?? request.toolCall.title ?? "";
  const more = said?.blockedProperties?.filter((one) => !why.includes(one)) ?? [];
  const about = said?.toolName ?? said?.hookName;
  return choiceCard(request, [why, ...more].join("\n"), about) ?? { unasked: HIDDEN_QUESTION };
}

// A question Kiro asks with its tool `user_input`, for which the person can also write an answer.
const readQuestion = Schema.decodeUnknownOption(
  Schema.Struct({
    toolCallId: Schema.String,
    question: Schema.String,
    options: Schema.optionalKey(
      Schema.NullOr(Schema.Array(Schema.Struct({ title: Schema.String, description: words }))),
    ),
  }),
);
const NO_ANSWER = "The person did not answer, which is not a yes. Go on without an answer.";

/** The person's answer in words. Kiro takes every other end of a question for a yes. */
async function answerInWords(person: AskPerson | undefined, params: unknown, gone: AbortSignal) {
  const asked = Option.getOrUndefined(readQuestion(params));
  const options = (asked?.options ?? []).map(({ title, description }) => ({
    label: title.trim(),
    description: description ?? "",
  }));
  if (!asked?.question.trim() || !areChoices(options.map(({ label }) => label)))
    return HIDDEN_QUESTION;
  const { toolCallId: id, question } = asked;
  const questions = [{ id, header: "", question, options, other: true }];
  const given = await answerTo(person, { ask: { kind: "questions", questions } }, gone);
  const [answer = ""] = given.allowed ? Object.values(given.answers ?? {}) : [];
  return answer.trim() || NO_ANSWER;
}

interface Run {
  /** The name ApplyCalm's own server has in this run alone. */
  readonly ours: string;
  readonly cwd: string;
}

const kiroCards =
  ({ ours, cwd }: Run): CardOf =>
  (call, around) => {
    const { request, told } = around;
    const { _meta: meta } = request;
    const kiro = Option.getOrUndefined(readMeta(meta))?.kiro;
    if (kiro === undefined && meta?.["kiro"] !== undefined) return UNREAD;
    const title = call.title ?? "";
    if (kiro?.type === "turn_approval") return reviewCard(kiro.files, title, around);
    // What asks by no tool is a command of a hook, or a question of a hook or of Kiro itself.
    if (kiro?.hookName !== undefined && kiro.command !== undefined)
      return { ask: { kind: "command", command: kiro.command, access: [] } };
    if (kiro?.toolId === undefined && kiro?.consent === undefined) return questionCard(around);
    const { toolId, command, consent } = kiro;
    const input = told.rawInput;
    if (consent?.capability === "mcp") {
      const { resource } = consent;
      return serverCard(resource, toolId === "tool_call" ? toolGets(resource, input) : input, ours);
    }
    // The run's folder is the one Kiro works in. Its `~` leads to a place nobody here knows.
    if (consent?.capability === "fs_write")
      return fileCard(toolId, input, { cwd, home: "" }) ?? HIDDEN;
    // A tool with neither can get a `command` that is none.
    const isCommand = command !== undefined || consent !== undefined;
    const known = isCommand ? commandCard(input, command, cwd) : undefined;
    if (known !== undefined) return known;
    const site =
      consent?.capability === "web_fetch" ? Option.getOrUndefined(readFetch(input)) : undefined;
    if (site !== undefined) return { ask: { kind: "command", site: site.url, access: [] } };
    const isSaid = typeof input === "object" && input !== null;
    const said = isSaid ? input : consent && { [consent.capability]: consent.resource };
    const ask = toolAsk(toolId ?? title, {
      ...said,
      ...(command === undefined ? {} : { command }),
    });
    return { ask: isSaid ? ask : { ...ask, note: "inputUnsaid" } };
  };

/** Answers what Kiro asks in one turn. It reads the words of a no beside the answer. */
export const kiroAsks = (person: AskPerson | undefined, run: Run): AcpAsks => ({
  ...acpAsks(person, kiroCards(run), (why) => ({ kiro: { rejectionReason: why } })),
  question: {
    method: "_kiro/userInput",
    answer: async (params, gone) => ({
      action: "answered",
      answer: await answerInWords(person, params, gone),
    }),
  },
});
