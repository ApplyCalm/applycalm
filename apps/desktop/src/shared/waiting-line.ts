// The line of applications that wait for the agent, as the page draws it and moves it.
import { Schema } from "effect";
import { ApplicationIdSchema, NamedAgentSchema } from "./job.ts";

/** The usage limit an entry waits for. */
const LineRestSchema = Schema.Struct({
  /** Whose limit it is. */
  agent: NamedAgentSchema,
  /** When the line goes on. */
  at: Schema.String,
  /** Whether the agent said that it resets then. Otherwise the line only tries it again. */
  told: Schema.Boolean,
});
export type LineRest = typeof LineRestSchema.Type;

const LineEntrySchema = Schema.Struct({
  application: ApplicationIdSchema,
  /**
   * What it waits for: the one before it, room for one more page while filled forms wait for the
   * person, or the person's word, as after a restart.
   */
  why: Schema.Literals(["turn", "forms", "restart"]),
  /** Whether there is room for its page, so the person can start it now. */
  room: Schema.Boolean,
  /** The AI account that is to work on it is at its usage limit, so it starts after the reset. */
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
  /** The applications that wait for the one at work, the next to start first. */
  readonly getLine: () => Promise<WaitingLine>;
  readonly moveInLine: (move: LineMove) => Promise<void>;
  /** Takes an application out of the line. Its turn stays due. */
  readonly leaveLine: (application: string) => Promise<void>;
  /** Starts it now, which stops the one at work. False means there is no room for its page. */
  readonly startWaiting: (application: string) => Promise<boolean>;
  /** Goes on with those that waited as the app closed. Until then none of them starts. */
  readonly goOnWithLine: () => Promise<void>;
}
