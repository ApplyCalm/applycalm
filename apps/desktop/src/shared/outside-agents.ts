// Settings' Outside agents, and the job one of them suggests, which waits for the person
// (docs/ARCHITECTURE.md §3.7).
import { Schema } from "effect";

const OutsideAgentsSchema = Schema.Union([
  Schema.Struct({ state: Schema.Literals(["off", "offNotSaved", "portTaken", "failed"]) }),
  /** The old key is still on the disk, where the next start would find it. */
  Schema.Struct({
    state: Schema.Literal("revokeNotSaved"),
    chosen: Schema.Boolean,
    /** The settings refused the Off too, so the next start would listen with that key. */
    offNotSaved: Schema.optionalKey(Schema.Literal(true)),
  }),
  Schema.Struct({
    state: Schema.Literal("on"),
    /** Where an agent of this computer finds ApplyCalm. */
    address: Schema.String,
    /** What the agent has to send. It opens the two outside tools and nothing else. */
    key: Schema.String,
  }),
]);
export type OutsideAgentsView = typeof OutsideAgentsSchema.Type;
export const parseOutsideAgents = Schema.decodeUnknownSync(OutsideAgentsSchema);

/** The cards an hour may bring, so no agent has one shown again and again. */
export const OUTSIDE_AN_HOUR = 5;

/** What names one card, also after Revoke has started the proposals' own numbers again. */
const CardNumber = Schema.Int.check(Schema.isGreaterThan(0));

const OutsideJobSchema = Schema.Struct({
  card: CardNumber,
  company: Schema.String,
  role: Schema.String,
  link: Schema.optionalKey(Schema.String),
});
/** A job an agent outside the app suggests, on the card that waits for the person. */
export type OutsideJob = typeof OutsideJobSchema.Type;
export const parseOutsideJob = Schema.decodeUnknownSync(Schema.NullOr(OutsideJobSchema));

export const AnswerOutsideSchema = Schema.Struct({ card: CardNumber, allowed: Schema.Boolean });
export type AnswerOutside = typeof AnswerOutsideSchema.Type;

/** How the person's answer ended: the application it added, or that it added none. */
const OutsideAnsweredSchema = Schema.Union([
  Schema.Struct({ added: Schema.String }),
  Schema.Struct({ ended: Schema.Literals(["refused", "refusedNotSaved", "failed", "gone"]) }),
]);
export type OutsideAnswered = typeof OutsideAnsweredSchema.Type;
export const parseOutsideAnswered = Schema.decodeUnknownSync(OutsideAnsweredSchema);

/** The IPC channels behind `OutsideAgentsBridge`. */
export const OUTSIDE_CHANNELS = {
  get: "outside:get",
  turn: "outside:turn",
  otherPort: "outside:other-port",
  revoke: "outside:revoke",
  changed: "outside:changed",
  job: "outside:job",
  answer: "outside:answer",
  jobChanged: "outside:job-changed",
  open: "outside:open",
} satisfies Record<string, string>;

/** What the page asks of the main process for the agents outside the app. */
export interface OutsideAgentsBridge {
  readonly getOutsideAgents: () => Promise<OutsideAgentsView>;
  readonly turnOutsideAgents: (on: boolean) => Promise<void>;
  /** Leaves a port another program holds. Each agent then needs the new address and key. */
  readonly otherOutsidePort: () => Promise<void>;
  /** Makes a new key and cuts off every agent that has the old one at once. */
  readonly revokeOutsideKey: () => Promise<void>;
  readonly onOutsideAgentsChanged: (listener: () => void) => () => void;
  /** The job that waits for the person's answer now, or null. */
  readonly getOutsideJob: () => Promise<OutsideJob | null>;
  readonly answerOutsideJob: (answer: AnswerOutside) => Promise<OutsideAnswered>;
  readonly onOutsideJobChanged: (listener: () => void) => () => void;
  /** The person pressed the notification of a suggested job. */
  readonly onOpenOutsideJob: (listener: () => void) => () => void;
}
