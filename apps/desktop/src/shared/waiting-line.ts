// The line of applications that wait for the agent, as the page draws it and moves it.
import { Schema } from "effect";
import { ApplicationIdSchema, NamedAgentSchema } from "./job.ts";

/** The usage limit an entry waits for. */
const LimitRestSchema = Schema.Struct({
  /** Whose limit it is. */
  agent: NamedAgentSchema,
  /** When the line goes on. */
  at: Schema.String,
  /** Whether the agent said that it resets then. Otherwise the line only tries it again. */
  told: Schema.Boolean,
  /** Another application on the account tries it now, and this one waits for how that ends. */
  trying: Schema.optionalKey(Schema.Literal(true)),
});
/** Nobody is signed in to the AI account an entry waits for, so the line starts nothing on it. */
const SignInRestSchema = Schema.Struct({
  /** Whose sign-in it is. */
  agent: NamedAgentSchema,
  signedOut: Schema.Literal(true),
  /** Another application tries the account now, and this one waits for how that ends. */
  trying: Schema.optionalKey(Schema.Literal(true)),
});
export type SignInRest = typeof SignInRestSchema.Type;
const LineRestSchema = Schema.Union([LimitRestSchema, SignInRestSchema]);
export type LineRest = typeof LineRestSchema.Type;

const LineEntrySchema = Schema.Struct({
  application: ApplicationIdSchema,
  /**
   * What it waits for: a place among those at work, the one at work on its website, room for one
   * more page while filled forms wait for the person, or the person's word, as after a restart.
   */
  why: Schema.Literals(["turn", "site", "forms", "restart"]),
  /** The application at work on its website, which it waits for. */
  beside: Schema.optionalKey(ApplicationIdSchema),
  /** Whether there is room for its page, so the person can start it. */
  room: Schema.Boolean,
  /** Every place is taken or another agent is on its website, so Start now only puts it first. */
  first: Schema.optionalKey(Schema.Literal(true)),
  /**
   * The AI account that is to work on it is at its usage limit, so it starts after the reset, or has
   * nobody signed in to it, so it starts after a sign-in.
   */
  rests: Schema.optionalKey(LineRestSchema),
});
export type LineEntry = typeof LineEntrySchema.Type;

const WaitingLineSchema = Schema.Struct({
  /** The applications the agent works on, the one that started first at the front. */
  running: Schema.Array(ApplicationIdSchema),
  /** How many open pages wait for the person, which is why one more may have no room. */
  pages: Schema.Number,
  /** The applications whose pages those are, once one that waits has no room. */
  holders: Schema.optionalKey(Schema.Array(ApplicationIdSchema)),
  /** Those that wait, the next to start first. */
  entries: Schema.Array(LineEntrySchema),
});
export type WaitingLine = typeof WaitingLineSchema.Type;
export const parseWaitingLine = Schema.decodeUnknownSync(WaitingLineSchema);

/**
 * What Start now did: started it, put it first in the line while every place is taken or another
 * agent is on its website, or nothing, as its page has no room or nobody is signed in to its account.
 */
const LineStartSchema = Schema.Literals(["started", "first", "noRoom", "signedOut"]);
export type LineStart = typeof LineStartSchema.Type;
export const parseLineStart = Schema.decodeUnknownSync(LineStartSchema);

/** A move to right before the entry `before`, or to the end when it is null. */
export const LineMoveSchema = Schema.Struct({
  application: ApplicationIdSchema,
  before: Schema.NullOr(ApplicationIdSchema),
});
type LineMove = typeof LineMoveSchema.Type;

/** The IPC channels of the line. bridge.ts holds the others. */
export const LINE_CHANNELS = {
  get: "line:get",
  move: "line:move",
  leave: "line:leave",
  start: "line:start",
  goOn: "line:go-on",
} as const;

/** What the page does with the line, beside the other calls of the bridge. */
export interface LineBridge {
  /** The applications at work and those that wait for a place, the next to start first. */
  readonly getLine: () => Promise<WaitingLine>;
  readonly moveInLine: (move: LineMove) => Promise<void>;
  /** Takes an application out of the line. Its turn stays due. */
  readonly leaveLine: (application: string) => Promise<void>;
  /** Starts it now, or puts it first in the line where it has to wait still. It stops nobody. */
  readonly startWaiting: (application: string) => Promise<LineStart>;
  /** Goes on with those that waited as the app closed. Until then none of them starts. */
  readonly goOnWithLine: () => Promise<void>;
}
