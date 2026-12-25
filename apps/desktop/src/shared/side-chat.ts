// The side chat of an application, as the page asks for it (ARCHITECTURE §3.7). The main process
// checks each input with these schemas (rule 26), and the preload each answer.
import { SideFailure, SideState } from "@applycalm/core/side-chat";
import { Schema } from "effect";
import { AgentSchema } from "./helpers.ts";
import { agentParts, ApplicationIdSchema, MESSAGE_MAX } from "./job.ts";
import { SafeSingleLine } from "./settings.ts";

export const SIDE_CHANNELS = {
  read: "job:side-chat",
  ask: "job:side-ask",
  stop: "job:side-stop",
  clear: "job:side-clear",
  changed: "job:side-changed",
} as const;

export const SideAskSchema = Schema.Struct({
  application: ApplicationIdSchema,
  text: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(MESSAGE_MAX)),
  /** The model the person named with `@`, or left out for the application's own agent. */
  agent: Schema.optionalKey(Schema.Struct(agentParts)),
  /** Whom the page named as who receives the words. A question that would tell another is not asked. */
  to: SafeSingleLine(200),
});
export type SideAsk = typeof SideAskSchema.Type;

/** The question the person's Stop names, so one asked since goes on. */
export const SideStopSchema = Schema.Struct({
  application: ApplicationIdSchema,
  question: Schema.Int,
});
export type SideStop = typeof SideStopSchema.Type;

/**
 * What came of it: the question is kept and at work, the one before it still is, the side chat is
 * being deleted, or the model or who receives the words is another one by now.
 */
const SideAskedSchema = Schema.Literals(["asked", "busy", "deleting", "changed"]);
export type SideAsked = typeof SideAskedSchema.Type;
export const parseSideAsked = Schema.decodeUnknownSync(SideAskedSchema);

const SideQuestionSchema = Schema.Struct({
  id: Schema.Int,
  question: Schema.String,
  agent: AgentSchema,
  state: SideState,
  why: Schema.NullOr(SideFailure),
  answer: Schema.NullOr(Schema.String),
  askedAt: Schema.String,
  endedAt: Schema.NullOr(Schema.String),
});
/** A question the person asked beside the application's work, with its answer once there is one. */
export type SideQuestion = typeof SideQuestionSchema.Type;
export const parseSideChat = Schema.decodeUnknownSync(Schema.Array(SideQuestionSchema));

/** The side chat's part of what the preload script gives the page. */
export interface SideChatCalls {
  readonly sideChat: (application: string) => Promise<readonly SideQuestion[]>;
  /** Fails when the app could not keep the question. */
  readonly askSideChat: (ask: SideAsk) => Promise<SideAsked>;
  /** The person's Stop on a question at work. The application's own turn goes on. */
  readonly stopSideChat: (stop: SideStop) => Promise<void>;
  readonly clearSideChat: (application: string) => Promise<void>;
  /** Hears which application's side chat changed, until the call it answers with. */
  readonly onSideChatChanged: (listener: (application: string) => void) => () => void;
}
