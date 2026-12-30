// Shows the person what Claude Code asks before it acts, in a run with their own setup alone
// (ARCHITECTURE §3.3, "User override"). It follows T3 Code's ClaudeAdapter.ts: a yes sends back the
// same input and no lasting rule. The owner reads every change to this file line by line (rule 28).
// The shapes are those of 2.1.358 with `--permission-prompt-tool stdio`.
import { Option, Schema } from "effect";
import {
  ASK_ANSWER_MAX,
  type AskAccess,
  type AskAnswer,
  type AskChange,
  type AskPerson,
  type HarnessAsk,
} from "../asks.ts";
import { judged, marked } from "../codex/at-work.ts";
import { readElicitation } from "../codex/elicitation.ts";

const OURS = "applycalm";
// A server of the person's own can be named "applycalm__notes", so a second "__" is not ours.
const OUR_TOOL = /^mcp__applycalm__(?!.*__)/su;
const NO = "The person did not allow this. Go on without it.";

/** What the person is asked, and what their yes sends back. */
interface Asked {
  readonly ask: HarnessAsk;
  readonly allow: (answers: Readonly<Record<string, string>>) => object;
  /** Whether a yes still does what the card said, where that can change while it waits. */
  readonly stands?: () => boolean;
}

const Tool = Schema.Struct({
  subtype: Schema.Literal("can_use_tool"),
  tool_name: Schema.String,
  tool_use_id: Schema.String,
  input: Schema.Record(Schema.String, Schema.Unknown),
  title: Schema.optionalKey(Schema.String),
  description: Schema.optionalKey(Schema.String),
  mcp_server: Schema.optionalKey(Schema.Struct({ name: Schema.String })),
  /** Why Claude Code asks, in its own words. */
  decision_reason: Schema.optionalKey(Schema.Unknown),
  /** The helper of the agent that asks, which can work in another folder. */
  agent_id: Schema.optionalKey(Schema.String),
});
type Tool = typeof Tool.Type;
const Form = Schema.Struct({
  subtype: Schema.Literal("elicitation"),
  mcp_server_name: Schema.String,
  message: Schema.String,
  mode: Schema.optionalKey(Schema.String),
  requested_schema: Schema.optionalKey(Schema.Unknown),
});
const readRequest = Schema.decodeUnknownOption(Schema.Union([Tool, Form]));

// A part these do not know could change what a yes does, so the whole input is shown in their place.
const whole = { onExcessProperty: "error" } as const;
const readCommand = Schema.decodeUnknownOption(
  Schema.Struct({
    command: Schema.String,
    description: Schema.optionalKey(Schema.String),
    timeout: Schema.optionalKey(Schema.Number),
    run_in_background: Schema.optionalKey(Schema.Literal(false)),
    dangerouslyDisableSandbox: Schema.optionalKey(Schema.Boolean),
  }),
  whole,
);
const readEdit = Schema.decodeUnknownOption(
  Schema.Struct({
    file_path: Schema.String,
    old_string: Schema.String,
    new_string: Schema.String,
    replace_all: Schema.optionalKey(Schema.Literal(false)),
  }),
  whole,
);
const readWrite = Schema.decodeUnknownOption(
  Schema.Struct({ file_path: Schema.String, content: Schema.String }),
  whole,
);
const readFetch = Schema.decodeUnknownOption(Schema.Struct({ url: Schema.String }));
const readQuestions = Schema.decodeUnknownOption(
  Schema.Struct({
    questions: Schema.Array(
      Schema.Struct({
        question: Schema.String,
        header: Schema.String,
        multiSelect: Schema.optionalKey(Schema.Boolean),
        options: Schema.Array(
          Schema.Struct({
            label: Schema.String.check(Schema.isMaxLength(ASK_ANSWER_MAX)),
            description: Schema.String,
          }),
        ),
      }),
    ),
  }),
);

type Input = Tool["input"];
/** A card, or why there is none and the agent hears a no at once. */
type Card = HarnessAsk | { readonly ask: HarnessAsk; readonly stands: () => boolean } | string;

function commandCard({ input, agent_id }: Tool, cwd: string): Card | undefined {
  const read = Option.getOrUndefined(readCommand(input));
  if (read === undefined) return undefined;
  const free = read.dangerouslyDisableSandbox === true;
  const access: AskAccess[] = free ? [{ to: "write", path: "/" }, { to: "network" }] : [];
  return {
    kind: "command",
    command: read.command,
    ...(agent_id === undefined ? { cwd } : {}),
    access,
    ...(read.description?.trim() ? { reason: read.description } : {}),
  };
}

/** `change` on a card, or the no to one that writes where the person can't see what is lost. */
function filesCard(change: AskChange): Card {
  const card = judged([change]);
  return card === undefined
    ? "ApplyCalm lets you change a file only with Edit, or write one that does not exist yet, at its absolute path."
    : { ask: { kind: "files", changes: card.changes }, stands: card.stands };
}

function editCard(input: Input): Card {
  const read = Option.getOrUndefined(readEdit(input));
  if (read === undefined)
    return "ApplyCalm shows the person each change of a file, so edit one place at a time and leave out replace_all.";
  const { file_path: path, old_string: old, new_string: text } = read;
  if (old === "") return filesCard({ change: "add", path, diff: marked("+", text) });
  const diff = [marked("-", old), marked("+", text)].filter((part) => part !== "").join("\n");
  return filesCard({ change: "update", path, diff });
}

function writeCard(input: Input): Card {
  const read = Option.getOrUndefined(readWrite(input));
  if (read === undefined)
    return "ApplyCalm can't show the person all of this, so give Write a file_path and its content alone.";
  return filesCard({ change: "add", path: read.file_path, diff: marked("+", read.content) });
}

function fetchCard(input: Input): Card | undefined {
  const read = Option.getOrUndefined(readFetch(input));
  return read && { kind: "command", site: read.url, access: [] };
}

function questionsCard(input: Input): Card | undefined {
  const asked = Option.getOrUndefined(readQuestions(input))?.questions ?? [];
  // Claude Code tells the answers apart by the questions' words.
  if (asked.length === 0 || new Set(asked.map(({ question }) => question)).size !== asked.length)
    return undefined;
  const questions = asked.map(({ multiSelect, ...one }) => ({
    ...one,
    id: one.question,
    other: true,
    ...(multiSelect === true ? { several: true as const } : {}),
  }));
  return { kind: "questions", questions };
}

/** A tool of the person's own server or of Claude Code itself, with all that it gets. */
function toolCard(request: Tool): HarnessAsk {
  const { tool_name, mcp_server, title, description, decision_reason: reason, input } = request;
  const [, named, tool] = /^mcp__(.+?)__(.+)$/su.exec(tool_name) ?? [];
  const server = mcp_server?.name ?? named;
  const lines = [title, description, typeof reason === "string" ? reason : undefined].filter(
    (line) => line?.trim(),
  );
  return {
    kind: "server",
    ...(server === undefined ? { server: "Claude Code", builtIn: true } : { server }),
    // A skill's own tools and hooks run after a yes with no more questions.
    ...(tool_name === "Skill" ? { lasts: true } : {}),
    tool: tool ?? tool_name,
    message: [...new Set(lines)].join("\n"),
    ...(Object.keys(input).length === 0 ? {} : { toolGets: JSON.stringify(input, null, 2) }),
  };
}

function cardOf(tool: Tool, cwd: string): Card {
  const { tool_name: name, input } = tool;
  if (name === "Edit") return editCard(input);
  if (name === "Write") return writeCard(input);
  if (name === "NotebookEdit")
    return "ApplyCalm can't show the person what this changes in the notebook.";
  const known = () => {
    if (name === "Bash" || name === "PowerShell") return commandCard(tool, cwd);
    if (name === "WebFetch") return fetchCard(input);
    return name === "AskUserQuestion" ? questionsCard(input) : undefined;
  };
  return known() ?? toolCard(tool);
}

/** Whether `tool` is the name of one of ApplyCalm's own. */
export const isOurTool = (tool: string): boolean => OUR_TOOL.test(tool);

/** Whether a tool is one of ApplyCalm's own, which asks the person itself where it has to. */
const isOurs = ({ tool_name, mcp_server }: Tool) =>
  isOurTool(tool_name) && (mcp_server?.name ?? OURS) === OURS;

/** Asks `person`, where a card that fails and a yes that no longer stands are each a no. */
async function answerOf(asked: Asked, person: AskPerson | undefined, gone: AbortSignal) {
  const stands = asked.stands ?? (() => true);
  const no: AskAnswer = { allowed: false };
  const given = (await person?.(asked.ask, gone, stands).catch(() => no)) ?? no;
  return given.allowed && stands() ? asked.allow(given.answers ?? {}) : undefined;
}

async function toolAnswer(tool: Tool, { cwd, person }: Around, gone: AbortSignal) {
  const { input, tool_use_id: toolUseID } = tool;
  const allow = (updatedInput: object) => ({ behavior: "allow", updatedInput, toolUseID });
  if (isOurs(tool)) return allow(input);
  const card = cardOf(tool, cwd);
  if (typeof card === "string") return { behavior: "deny", message: card, toolUseID };
  const asked = {
    ...("ask" in card ? card : { ask: card }),
    allow: (answers: Readonly<Record<string, string>>) =>
      allow("kind" in card && card.kind === "questions" ? { ...input, answers } : input),
  };
  return (await answerOf(asked, person, gone)) ?? { behavior: "deny", message: NO, toolUseID };
}

async function formAnswer(form: typeof Form.Type, { person }: Around, gone: AbortSignal) {
  const asked = readElicitation({
    serverName: form.mcp_server_name,
    mode: form.mode ?? "form",
    message: form.message,
    requestedSchema: form.requested_schema,
  });
  if (asked === undefined) return { action: "decline" };
  const { action, content } = asked.allow();
  const yes = await answerOf({ ask: asked.ask, allow: () => ({ action, content }) }, person, gone);
  return yes ?? { action: "decline" };
}

/** Who answers Claude Code, and the folder its commands run in. */
interface Around {
  readonly cwd: string;
  readonly person: AskPerson | undefined;
}

/** What Claude Code hears for `request`, or nothing for a request ApplyCalm does not know. */
export async function answerClaude(
  request: unknown,
  around: Around,
  gone: AbortSignal,
): Promise<object | undefined> {
  const read = Option.getOrUndefined(readRequest(request));
  if (read === undefined) return undefined;
  return read.subtype === "can_use_tool"
    ? toolAnswer(read, around, gone)
    : formAnswer(read, around, gone);
}

const readLine = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      type: Schema.Literals(["control_request", "control_cancel_request"]),
      request_id: Schema.String,
      request: Schema.optionalKey(Schema.Unknown),
    }),
  ),
);

/**
 * Answers what Claude Code asks in its lines by `write`. A request it takes back, and one that
 * still waits as the turn ends, gets no answer.
 */
export function claudeAsks(around: Around, write: (line: string) => void) {
  const open = new Map<string, AbortController>();
  let over = false;
  const answer = async (request_id: string, request: unknown) => {
    const waits = new AbortController();
    open.set(request_id, waits);
    const response = await answerClaude(request, around, waits.signal);
    open.delete(request_id);
    if (waits.signal.aborted) return;
    const said = response
      ? { subtype: "success", request_id, response }
      : { subtype: "error", request_id, error: "ApplyCalm does not take this request." };
    write(JSON.stringify({ type: "control_response", response: said }) + "\n");
  };
  return {
    /**
     * Whether `line` was a request, or one taken back, and no news of the turn. One under the id of
     * a request that waits still is the same one, and one that comes past the end has nobody to hear.
     */
    hear(line: string): boolean {
      const read = Option.getOrUndefined(readLine(line));
      if (read === undefined) return false;
      const { type, request_id, request } = read;
      if (type === "control_cancel_request") open.get(request_id)?.abort();
      else if (!over && !open.has(request_id)) void answer(request_id, request);
      return true;
    },
    end: () => {
      over = true;
      for (const waits of open.values()) waits.abort();
    },
  };
}
