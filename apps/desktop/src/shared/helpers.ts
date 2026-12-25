// The helpers an application's agents asked, as the page shows them (ARCHITECTURE §3.7). The
// preload checks what it gives the page with these schemas.
import { HelperSends } from "@applycalm/core/helper-events";
import { Schema } from "effect";
import { CliProviderSchema } from "./settings.ts";

export const AgentSchema = Schema.Struct({
  pi: Schema.optionalKey(Schema.Literal(true)),
  openCode: Schema.optionalKey(Schema.Literal(true)),
  cli: Schema.optionalKey(CliProviderSchema),
  accountName: Schema.NullOr(Schema.String),
  model: Schema.NullOr(Schema.String),
  effort: Schema.NullOr(Schema.String),
  serviceTier: Schema.NullOr(Schema.String),
});

export const HelperSchema = Schema.Struct({
  id: Schema.Int,
  /** The run that asked it. */
  run: Schema.Int,
  startedAt: Schema.String,
  /** When it began to work, or null for one that never got the person's yes. */
  workedFrom: Schema.NullOr(Schema.String),
  /** The app's next start, for a helper a crash cut off. */
  endedAt: Schema.NullOr(Schema.String),
  /** What it was asked to do, or null for a helper from before the app kept that. */
  task: Schema.NullOr(Schema.String),
  /** The agent that did it, or null for a helper from before the app kept that. */
  agent: Schema.NullOr(AgentSchema),
  /** Who asked it. One the person asked works beside the runs, under the last one. */
  asker: Schema.Literals(["agent", "person"]),
  /** `asking` waits for the person's yes. `unknown` is over, and nothing an earlier build kept says how. */
  state: Schema.Literals([
    "asking",
    "working",
    "finished",
    "failed",
    "declined",
    "byPerson",
    "turnEnded",
    "appClosed",
    "unknown",
  ]),
  /** Where a Codex that waits for the person's yes would send what it is told. */
  sends: Schema.optionalKey(HelperSends),
  /** Why a failed one failed, or null where that was not kept. */
  why: Schema.NullOr(
    Schema.Literals(["outOfTime", "noAnswer", "notReady", "providerChanged", "siteTakenBack"]),
  ),
  result: Schema.NullOr(Schema.String),
});
export type Helper = typeof HelperSchema.Type;

/** An agent that worked on an application, as its runs name it, with the helpers it asked. */
export const WorkerSchema = Schema.Struct({
  agent: AgentSchema,
  helpers: Schema.Array(HelperSchema),
});
