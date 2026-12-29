// The words the command line tool takes (ARCHITECTURE §9). Whoever starts it is an untrusted caller,
// so each command has a schema of its own, and a word that fits none runs nothing.
import { Option, Schema } from "effect";
import { AgentMessageSchema, ApplicationIdSchema, MESSAGE_MAX } from "../../shared/job.ts";
import { SENT_MAX } from "../../shared/sent-job.ts";

/** The name of the script beside the app that starts it for one command (scripts/command-line.ts). */
export const TOOL = "applycalm-cli";

/**
 * What that script puts before the person's words. Chromium reads no switch after the two dashes,
 * so no word of a command changes how the program runs.
 */
export const MARK = ["--", "command"] as const;

/** The words of the command this program was started for, or undefined when it starts as the app. */
export function commandIn(argv: readonly string[]): readonly string[] | undefined {
  // Its place is fixed: the system puts a link from a web page there, and that is never the mark.
  return MARK.every((word, at) => argv[at + 1] === word) ? argv.slice(1 + MARK.length) : undefined;
}

/** What each command takes, as the help writes it. */
export const USAGE = {
  list: "list [--json]",
  show: "show NUMBER [--json]",
  start: "start LINK [--wait]",
  startInput: "start - [--wait]",
  send: "send NUMBER TEXT",
  sendInput: "send NUMBER -",
} as const;

const CommandSchema = Schema.Union([
  Schema.Struct({
    name: Schema.Literal("list"),
    args: Schema.Tuple([]),
    flagged: Schema.Boolean,
  }),
  Schema.Struct({
    name: Schema.Literal("show"),
    args: Schema.Tuple([ApplicationIdSchema]),
    flagged: Schema.Boolean,
  }),
  Schema.Struct({
    name: Schema.Literal("start"),
    args: Schema.Tuple([Schema.String.check(Schema.isMaxLength(SENT_MAX))]),
    flagged: Schema.Boolean,
  }),
  Schema.Struct({
    name: Schema.Literal("send"),
    args: Schema.Tuple([ApplicationIdSchema, Schema.String]),
    flagged: Schema.Literal(false),
  }),
]);
/** A command, its words, and whether its one option was among them. */
export type Command = typeof CommandSchema.Type | { readonly name: "help" };

const readCommand = Schema.decodeUnknownOption(CommandSchema, { onExcessProperty: "error" });
const HELP: ReadonlySet<string> = new Set(["help", "--help", "-h"]);
const OPTIONS: ReadonlyMap<string, string> = new Map([
  ["list", "--json"],
  ["show", "--json"],
  ["start", "--wait"],
]);

/** The command `words` ask for, or undefined when no command takes them. */
export function readWords(words: readonly string[]): Command | undefined {
  const [name = "help", ...rest] = words;
  if (HELP.has(name)) return { name: "help" };
  const option = OPTIONS.get(name);
  const at = option === undefined ? -1 : rest.indexOf(option);
  const args = at === -1 ? rest : rest.toSpliced(at, 1);
  return Option.getOrUndefined(readCommand({ name, args, flagged: at !== -1 }));
}

// A line break and a tab are text. Every other control character is a key press or a colour.
const isPlain = (text: string): boolean => !/[\p{Cc}--[\n\t]]/v.test(text);

const HandoverSchema = Schema.Struct({
  command: Schema.Literal("send"),
  application: AgentMessageSchema.fields.application,
  text: AgentMessageSchema.fields.text.check(Schema.makeFilter(isPlain)),
  at: Schema.Int,
  /** A name of its own, as two commands can send the same words at one moment. */
  handed: Schema.String.check(Schema.isUUID()),
});
/** A message the tool hands to the open app: its application, its words and when it did so. */
export type Handover = typeof HandoverSchema.Type;

const readHandover = Schema.decodeUnknownOption(HandoverSchema);

/** The message in what a second start of the program handed over, if it holds one. */
export const handoverIn = (data: unknown): Handover | undefined =>
  Option.getOrUndefined(readHandover(data));

export type WrongText = "noText" | "tooLong" | "notPlain";

/**
 * The message `given` is for `application`, as `over` says it is handed over, and trimmed as the
 * message box trims it, or why it is none.
 */
export function readMessage(
  application: string,
  given: string,
  over: Pick<Handover, "at" | "handed">,
): { readonly kept: Handover } | { readonly wrong: WrongText } {
  const text = given.replace(/\r\n?/g, "\n").trim();
  if (text === "") return { wrong: "noText" };
  if (text.length > MESSAGE_MAX) return { wrong: "tooLong" };
  const kept = handoverIn({ command: "send", application, text, ...over });
  return kept === undefined ? { wrong: "notPlain" } : { kept };
}
