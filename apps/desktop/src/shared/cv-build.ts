// A CV built with the agent, as its page reads it (ARCHITECTURE §7, step 1): from a page about the
// person, a file or their answers, and then the questions about what is still missing. The main
// process keeps it over a restart, and the page asks for it again each time it moved on.
import { Schema } from "effect";
import { FindAnswerSchema } from "./import-review.ts";
import { ImportRanSchema, PlainForSchema } from "./import-state.ts";
import type { Agent } from "./job.ts";
import { ShownAgentSchema } from "./shown-agent.ts";

/** The most parts of pages one CV is built from. */
export const PARTS_MAX = 8;
/** The longest answer taken. */
export const ANSWER_MAX = 4000;

/** What the agent starts from. */
export const BuildStartSchema = Schema.Literals(["page", "file", "nothing"]);
export type BuildStart = typeof BuildStartSchema.Type;

/** What the CV is for, which its end leads back to: as an import's, or the set-up. */
export const BuildForSchema = Schema.Union([PlainForSchema, Schema.Literal("setup")]);
export type BuildFor = typeof BuildForSchema.Type;

/** A part of a page about the person, which ApplyCalm read at their press. */
const PagePartSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  address: Schema.String,
  /** It was longer than ApplyCalm takes, so its end is missing. */
  cut: Schema.Boolean,
  /** Its text went to an agent once. */
  sent: Schema.Boolean,
});
export type PagePart = typeof PagePartSchema.Type;

/** `gap` is a question of the agent's. The words of the others are ApplyCalm's own. */
export const BuildAskSchema = Schema.Struct({
  about: Schema.Literals(["contact", "reach", "work", "study", "skills", "gap"]),
  /** The agent's own words, for a `gap` alone. */
  question: Schema.optionalKey(Schema.String),
  why: Schema.optionalKey(Schema.String),
  /** Null once skipped, and left out until the person answered or skipped it. */
  answer: Schema.optionalKey(Schema.NullOr(Schema.String)),
});
export type BuildAsk = typeof BuildAskSchema.Type;

const Asks = Schema.Array(BuildAskSchema);
const StepSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("start") }),
  Schema.Struct({ kind: Schema.Literal("page"), parts: Schema.Array(PagePartSchema) }),
  /** What the CV is built from is in the CV import, which reads it or waits with its review. */
  Schema.Struct({ kind: Schema.Literal("import") }),
  /** The CV is saved, and the agent can look for what is missing. */
  Schema.Struct({
    kind: Schema.Literal("offer"),
    /** How the last try ended that gave no question. */
    ended: Schema.optionalKey(
      Schema.Union([FindAnswerSchema, Schema.Struct({ kind: Schema.Literal("failed") })]),
    ),
    ran: Schema.optionalKey(ImportRanSchema),
  }),
  Schema.Struct({ kind: Schema.Literal("asking"), since: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("question"), at: Schema.Int, asks: Asks }),
  /** Every question was reached, and the answers can go to the agent. */
  Schema.Struct({ kind: Schema.Literal("answers"), asks: Asks }),
  Schema.Struct({
    kind: Schema.Literal("done"),
    /** The agent looked for questions and had none. */
    none: Schema.optionalKey(Schema.Boolean),
    /** How many things were left out of it, as no page or answer says them. */
    leftOut: Schema.optionalKey(Schema.Int),
  }),
]);
export type BuildStep = typeof StepSchema.Type;

export const BuildStateSchema = Schema.Struct({
  step: StepSchema,
  /** What the CV is for, once what waited for it is still there. */
  from: BuildForSchema,
  /** The CV, once it is saved. */
  cv: Schema.NullOr(
    Schema.Struct({ id: Schema.Int, name: Schema.String, language: Schema.String }),
  ),
});
export type BuildState = typeof BuildStateSchema.Type;
export const parseBuildState = Schema.decodeUnknownSync(BuildStateSchema);

export const StartBuildSchema = Schema.Struct({ start: BuildStartSchema, from: BuildForSchema });
export type StartBuild = typeof StartBuildSchema.Type;

/** The yes to a card: the page and the AI it named. */
const PageYesSchema = Schema.Struct({
  address: Schema.String.check(Schema.isMaxLength(8192)),
  to: ShownAgentSchema,
});
export const ReadPartSchema = Schema.Struct({ agreed: Schema.NullOr(PageYesSchema) });
export type ReadPart = typeof ReadPartSchema.Type;

/** What came of a press that sends: `importOpen` as the person's own files are in the import. */
const BuildSentSchema = Schema.Literals(["sent", "importOpen", "nothing"]);
export type BuildSent = typeof BuildSentSchema.Type;
export const parseBuildSent = Schema.decodeUnknownSync(BuildSentSchema);

/** What a press on Read this page came to. */
export const PartReadSchema = Schema.Union([
  /** `again`: the page was there already, and took its own place. */
  Schema.Struct({ kind: Schema.Literal("read"), again: Schema.Boolean }),
  /** The card for this site and person comes first. */
  Schema.Struct({
    kind: Schema.Literal("ask"),
    site: Schema.String,
    title: Schema.String,
    address: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("refused"),
    why: Schema.Literals([
      "noPage",
      "private",
      "keptOff",
      "signIn",
      "agentAtWork",
      "unreadable",
      "full",
      "agentChanged",
    ]),
  }),
]);
export type PartRead = typeof PartReadSchema.Type;
export const parsePartRead = Schema.decodeUnknownSync(PartReadSchema);

const PlaceSchema = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 9 }));
/** An answer to the question at that place, or null to skip it. */
export const BuildAnswerSchema = Schema.Struct({
  at: PlaceSchema,
  answer: Schema.NullOr(Schema.String.check(Schema.isNonEmpty(), Schema.isMaxLength(ANSWER_MAX))),
});
export type BuildAnswer = typeof BuildAnswerSchema.Type;
/** The question to go back to. */
export const BuildPlaceSchema = PlaceSchema;
export const PartIdSchema = Schema.String.check(Schema.isPattern(/^\d{1,6}$/));

export const BUILD_CHANNELS = {
  get: "cv-build:get",
  start: "cv-build:start",
  read: "cv-build:read",
  drop: "cv-build:drop",
  send: "cv-build:send",
  ask: "cv-build:ask",
  confirm: "cv-build:confirm",
  stop: "cv-build:stop",
  answer: "cv-build:answer",
  back: "cv-build:back",
  finish: "cv-build:finish",
  end: "cv-build:end",
  changed: "cv-build:changed",
} as const;

export interface BuildBridge {
  /** The CV as it stands, opened from what a CV is for, or for itself. */
  readonly getCvBuild: (from: BuildFor) => Promise<BuildState>;
  /** Starts a CV with the agent. False while the import still holds one of the person's. */
  readonly startCvBuild: (start: StartBuild) => Promise<boolean>;
  /** Has ApplyCalm read the page on show. Nothing of it goes to the agent yet. */
  readonly readCvPage: (read: ReadPart) => Promise<PartRead>;
  readonly dropCvPage: (id: string) => Promise<void>;
  /** Gives the pages or the answers to the CV import, which has `to` sort them. */
  readonly sendCvBuild: (to: Agent) => Promise<BuildSent>;
  /** Has the agent look for what the CV is missing. False when Settings name another one by now. */
  readonly askCvBuild: (to: Agent) => Promise<boolean>;
  readonly confirmCvBuild: () => Promise<void>;
  readonly stopCvBuild: () => Promise<void>;
  readonly answerCvBuild: (answer: BuildAnswer) => Promise<void>;
  readonly backInCvBuild: (at: number) => Promise<void>;
  /** Leaves the questions, and keeps the CV as it is. */
  readonly finishCvBuild: () => Promise<void>;
  /** Forgets all it holds. A saved CV stays. */
  readonly endCvBuild: () => Promise<void>;
  readonly onCvBuildChanged: (listener: () => void) => () => void;
}
