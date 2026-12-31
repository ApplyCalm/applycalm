// The cards for what Grok Build asks with the person's own setup (ARCHITECTURE §3.3, "User
// override"). The shapes are those of 1.0.104. The owner reads every change to this file line by line
// (rule 28).
import { Option, Schema } from "effect";
import {
  type AcpAsks,
  acpAsks,
  type AcpCard,
  answerTo,
  areChoices,
  asJson,
  builtInAsk,
  type CardOf,
  HIDDEN_QUESTION,
  NO_ANSWER,
} from "../acp/asks.ts";
import { changedCard, editCard, placeOf, type Places, writeCard } from "../acp/file-cards.ts";
import type { AskPerson } from "../asks.ts";

const GROK = "Grok Build";
const HIDDEN =
  "ApplyCalm can't show the person all that this changes. Name the file by its full path. Change one place of a text file with search_replace, with an old_string that is in the file once and word for word, or write a whole text file with write.";

// Grok's own words for a request, which the model does not write.
const TOOL = "x.ai/tool";
const ASKED_BY = "x.ai/requestingSessionId";
const readMeta = Schema.decodeUnknownOption(
  Schema.Struct({
    [TOOL]: Schema.optionalKey(Schema.Struct({ name: Schema.String })),
    [ASKED_BY]: Schema.optionalKey(Schema.String),
  }),
);

// `variant` is Grok's word for the kind of a call, beside what the tool gets. A part these do not
// know could change what a yes does, so the card shows the whole input then.
const whole = { onExcessProperty: "error" } as const;
const words = Schema.optionalKey(Schema.NullOr(Schema.String));
const readCommand = Schema.decodeUnknownOption(
  Schema.Struct({
    variant: Schema.Literal("Bash"),
    command: Schema.String,
    description: words,
    is_background: Schema.optionalKey(Schema.Literal(false)),
    // How long Grok waits before it goes on beside the command.
    block_until_ms: Schema.optionalKey(Schema.NullOr(Schema.Number)),
  }),
  whole,
);
const readEdit = Schema.decodeUnknownOption(
  Schema.Struct({
    variant: Schema.Literal("SearchReplace"),
    file_path: Schema.String,
    old_string: Schema.String,
    new_string: Schema.String,
    // The card needs the words in one place alone, so all places are that one.
    replace_all: Schema.optionalKey(Schema.Boolean),
  }),
  whole,
);
const readWrite = Schema.decodeUnknownOption(
  Schema.Struct({
    variant: Schema.Literal("Write"),
    file_path: Schema.String,
    content: Schema.String,
  }),
  whole,
);
const readServerTool = Schema.decodeUnknownOption(
  Schema.Struct({
    variant: Schema.Literals(["UseTool", "MCPTool"]),
    tool_name: Schema.String,
    tool_input: Schema.Unknown,
  }),
  whole,
);
const readInput = Schema.decodeUnknownOption(Schema.Record(Schema.String, Schema.Unknown));

function commandCard(input: unknown, cwd: string | undefined): AcpCard | undefined {
  const read = Option.getOrUndefined(readCommand(input));
  if (read === undefined) return undefined;
  return {
    ask: {
      kind: "command",
      command: read.command,
      ...(cwd === undefined ? {} : { cwd }),
      access: [],
      ...(read.description?.trim() ? { reason: read.description } : {}),
    },
  };
}

/** The card of a call that changes a file, or nothing where the person could not judge it. */
function fileCard(input: unknown, places: Places): AcpCard | undefined {
  const write = Option.getOrUndefined(readWrite(input));
  if (write) return writeCard(write.file_path, write.content, places);
  const edit = Option.getOrUndefined(readEdit(input));
  if (edit === undefined) return undefined;
  const { file_path: path, old_string: old, new_string: now } = edit;
  if (old !== "") return editCard({ path, old, now }, places);
  // Without words to look for, Grok makes the file.
  return changedCard(placeOf(path, places), (before) => (before === null ? now : undefined));
}

interface Run {
  /** The name ApplyCalm's own server has in this run alone. */
  readonly ours: string;
  /** The folder Grok works in, and the home its `~` stands for. */
  readonly cwd: string;
  readonly home: string;
}

const grokCards =
  ({ ours, cwd, home }: Run): CardOf =>
  ({ _meta: meta, title, rawInput }, { request }) => {
    const told = Option.getOrUndefined(readMeta(meta));
    // A helper of the agent asks by a session of its own, and can work in another folder.
    const places: Places = told?.[ASKED_BY] === request.sessionId ? { cwd, home } : { home };
    const parts: Readonly<Record<string, unknown>> =
      Option.getOrUndefined(readInput(rawInput)) ?? {};
    const { variant, ...input } = parts;
    const asker = told?.[TOOL]?.name ?? "";
    // What a server's tool gets can read as a call of a tool of Grok's own, whose names have no `__`.
    const isServers = asker.includes("__");
    if (!isServers && (variant === "SearchReplace" || variant === "Write"))
      return fileCard(rawInput, places) ?? HIDDEN;
    const command = isServers ? undefined : commandCard(rawInput, places.cwd);
    if (command) return command;
    const read = Option.getOrUndefined(readServerTool(rawInput));
    // The input of any other tool can read as a call of a server's.
    const tool = read && ["use_tool", read.tool_name].includes(asker) ? read : undefined;
    // ApplyCalm's own tools ask the person themselves.
    if (tool?.tool_name.startsWith(`${ours}__ac_`)) return undefined;
    const [, server, named] = /^(.+?)__(.+)$/su.exec(tool?.tool_name ?? "") ?? [];
    if (server !== undefined && named !== undefined)
      return {
        ask: { kind: "server", server, tool: named, message: "", ...asJson(tool?.tool_input) },
      };
    const all = isServers ? parts : input;
    const gets = Object.keys(all).length === 0 ? undefined : all;
    return { ask: builtInAsk(GROK, told?.[TOOL]?.name ?? title ?? undefined, gets) };
  };

const readQuestions = Schema.decodeUnknownOption(
  Schema.Struct({
    questions: Schema.Array(
      Schema.Struct({
        question: Schema.String,
        multiSelect: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
        options: Schema.Array(
          Schema.Struct({ label: Schema.String, description: words, preview: words }),
        ),
      }),
    ),
  }),
);

/** The person's answers. Grok would tell its agent to judge for itself where there is none. */
async function answersOf(person: AskPerson | undefined, params: unknown, gone: AbortSignal) {
  const asked = Option.getOrUndefined(readQuestions(params))?.questions ?? [];
  if (asked.length === 0) return { outcome: "cancelled" };
  const questions = asked.map(({ question, multiSelect, options }) => ({
    id: question,
    header: "",
    question,
    options: options.map(({ label, description, preview }) => ({
      label: label.trim(),
      description: [description, preview].filter((part) => part?.trim()).join("\n"),
    })),
    other: true,
    ...(multiSelect === true ? { several: true as const } : {}),
  }));
  // Grok tells the answers apart by the questions' words.
  const isClear =
    new Set(questions.map(({ id }) => id)).size === questions.length &&
    questions.every(
      ({ id, options }) => id.trim() !== "" && areChoices(options.map(({ label }) => label)),
    );
  const given = isClear
    ? await answerTo(person, { ask: { kind: "questions", questions } }, gone)
    : undefined;
  const said = new Map(Object.entries((given?.allowed ? given.answers : undefined) ?? {}));
  const none = isClear ? NO_ANSWER : HIDDEN_QUESTION;
  const answers = questions.map(({ id }) => [id, [said.get(id)?.trim() || none]]);
  return { outcome: "accepted", answers: Object.fromEntries(answers) };
}

const readPlan = Schema.decodeUnknownOption(
  Schema.Struct({ planContent: Schema.NullOr(Schema.String) }),
);

/** Whether the person takes the plan Grok wrote. Without a yes the plan ends, and the turn goes on. */
async function planOf(person: AskPerson | undefined, params: unknown, gone: AbortSignal) {
  const read = Option.getOrUndefined(readPlan(params));
  const no = { outcome: "abandoned" };
  if (read === undefined) return no;
  const gets = read.planContent === null ? undefined : { plan: read.planContent };
  const ask = builtInAsk(GROK, "exit_plan_mode", gets);
  return (await answerTo(person, { ask }, gone)).allowed ? { outcome: "approved" } : no;
}

/** Answers what Grok asks in one turn. A no without `followup_message` would end that turn. */
export const grokAsks = (person: AskPerson | undefined, run: Run): AcpAsks => ({
  ...acpAsks(person, grokCards(run), (why) => ({ followup_message: why })),
  own: [
    {
      method: "_x.ai/ask_user_question",
      answer: (params, gone) => answersOf(person, params, gone),
    },
    { method: "_x.ai/exit_plan_mode", answer: (params, gone) => planOf(person, params, gone) },
  ],
});
