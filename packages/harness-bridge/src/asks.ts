// What an agent that runs with the person's own setup asks them before it acts (ARCHITECTURE §3.3,
// "User override"), in the words of no one harness. A locked run asks only about its steps in the
// page, which ApplyCalm asks itself where the person chose so (§4.4).
import { Schema } from "effect";

/** The longest answer the person may write to a question, and the longest option they can pick. */
export const ASK_ANSWER_MAX = 4000;

const Reason = { reason: Schema.optionalKey(Schema.String) };

const Way = { to: Schema.Literals(["read", "write", "block"]) };

/**
 * One thing the agent wants to reach: a path it reads or writes, one kept from it, or the network.
 * A `place` is one its harness names with no path: the person's folder for temporary files, or the
 * system files a program needs to run.
 */
export const AskAccess = Schema.Union([
  Schema.Struct({ ...Way, path: Schema.String }),
  Schema.Struct({ ...Way, place: Schema.Literals(["temp", "system"]) }),
  Schema.Struct({ to: Schema.Literal("network") }),
]);
export type AskAccess = typeof AskAccess.Type;

/**
 * A file the agent wants to change. A file it moves has the place it goes to. `diff` is the text
 * that changes, each line marked as a diff marks it, and is empty when no text does.
 */
export const AskChange = Schema.Struct({
  change: Schema.Literals(["add", "update", "delete"]),
  path: Schema.String,
  movedTo: Schema.optionalKey(Schema.String),
  diff: Schema.String,
});
export type AskChange = typeof AskChange.Type;

export const AskQuestion = Schema.Struct({
  id: Schema.String,
  header: Schema.String,
  question: Schema.String,
  /** None when the person writes the answer. */
  options: Schema.Array(Schema.Struct({ label: Schema.String, description: Schema.String })),
  /** The person can write an answer beside the options. */
  other: Schema.Boolean,
  /** The person can pick more than one option, which the answer names with ", " between them. */
  several: Schema.optionalKey(Schema.Literal(true)),
});
export type AskQuestion = typeof AskQuestion.Type;

/**
 * One step the agent wants to take in the page. `field` is the name the page gives it, left out
 * where it gives none, and `about` the words around it, as the question of a Yes button.
 */
export const AskStep = Schema.Struct({
  does: Schema.Literals(["type", "choose", "tick", "untick", "attach", "pressButton", "pressKey"]),
  field: Schema.optionalKey(Schema.String),
  about: Schema.Array(Schema.String),
  /** The text it types, the option it chooses, the file it attaches or the key it presses. */
  value: Schema.optionalKey(Schema.String),
});
export type AskStep = typeof AskStep.Type;

export const HarnessAsk = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("command"),
    /** The command, or the words typed into one that runs. Absent when it asks for a site alone. */
    command: Schema.optionalKey(Schema.String),
    /** The command that runs, when `command` is typed into it. */
    into: Schema.optionalKey(Schema.String),
    cwd: Schema.optionalKey(Schema.String),
    /** The site the command wants to reach, such as `https://example.com`. */
    site: Schema.optionalKey(Schema.String),
    access: Schema.Array(AskAccess),
    ...Reason,
  }),
  Schema.Struct({
    kind: Schema.Literal("files"),
    changes: Schema.Array(AskChange),
    ...Reason,
  }),
  Schema.Struct({
    kind: Schema.Literal("permissions"),
    cwd: Schema.String,
    access: Schema.Array(AskAccess),
    ...Reason,
  }),
  Schema.Struct({
    kind: Schema.Literal("server"),
    /** The person's own server, or the harness where the tool is `builtIn`. */
    server: Schema.String,
    builtIn: Schema.optionalKey(Schema.Literal(true)),
    /** The name of the tool it wants to run, where the request gives it apart from its words. */
    tool: Schema.optionalKey(Schema.String),
    message: Schema.String,
    /** A yes lets what the tool brings with it run without asking until the turn is over. */
    lasts: Schema.optionalKey(Schema.Literal(true)),
    /** What a yes sends the server, a line for each field, when it is more than the yes. */
    sends: Schema.optionalKey(Schema.String),
    /** What the tool it wants to run gets, as JSON, by the request's own word. */
    toolGets: Schema.optionalKey(Schema.String),
    /** What the person has to know beside it: a no undoes all of the turn, or its input is unsaid. */
    note: Schema.optionalKey(Schema.Literals(["undoesTurn", "inputUnsaid"])),
  }),
  Schema.Struct({ kind: Schema.Literal("questions"), questions: Schema.Array(AskQuestion) }),
  Schema.Struct({
    kind: Schema.Literal("steps"),
    steps: Schema.Array(AskStep),
    /** It asks because the agent looked at another application, and not by the person's mode. */
    afterLook: Schema.optionalKey(Schema.Literal(true)),
  }),
  /** A job the agent proposes to add as an application of its own (tools/threads.ts). */
  Schema.Struct({
    kind: Schema.Literal("application"),
    company: Schema.String,
    role: Schema.String,
    /** The job's whole address, or none when the agent has only its name. */
    link: Schema.optionalKey(Schema.String),
  }),
  /** A message the agent wrote for the agent of application `to` (tools/threads.ts). */
  Schema.Struct({
    kind: Schema.Literal("message"),
    to: Schema.Int,
    /** The names the person knows it by, or null where it has none yet. */
    company: Schema.NullOr(Schema.String),
    role: Schema.NullOr(Schema.String),
    text: Schema.String,
  }),
  /** A copy of its own application, which the agent suggests to try another CV. */
  Schema.Struct({ kind: Schema.Literal("copy") }),
  /** The CV of its application, a copy, for use in the original `to`, by the names it has. */
  Schema.Struct({
    kind: Schema.Literal("cvBack"),
    to: Schema.Int,
    company: Schema.NullOr(Schema.String),
    role: Schema.NullOr(Schema.String),
  }),
]);
export type HarnessAsk = typeof HarnessAsk.Type;

/** The person's answer. A yes holds for this one request, with an answer to each question it asks. */
export type AskAnswer =
  | { readonly allowed: false }
  | { readonly allowed: true; readonly answers?: Readonly<Record<string, string>> };

/**
 * Shows the person `ask`, and answers once they do. `gone` aborts when nothing waits for it now.
 * `stands` looks whether a yes still does what the card said. One that no longer does goes to the
 * agent as a no.
 */
export type AskPerson = (
  ask: HarnessAsk,
  gone: AbortSignal,
  stands: () => boolean | Promise<boolean>,
) => Promise<AskAnswer>;
