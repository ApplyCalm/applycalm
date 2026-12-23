// The helpers an application's agents asked, as the page shows them (ARCHITECTURE §3.7). The
// preload checks what it gives the page with these schemas.
import { Schema } from "effect";
import { CliProviderSchema } from "./settings.ts";

export const HelperSchema = Schema.Struct({
  id: Schema.Int,
  /** The run that asked it. */
  run: Schema.Int,
  startedAt: Schema.String,
  /** The app's next start, for a helper the app closed on. */
  endedAt: Schema.NullOr(Schema.String),
  /** What it was asked to do, or null for a helper from before the app kept that. */
  task: Schema.NullOr(Schema.String),
  state: Schema.Literals(["working", "finished", "failed", "byPerson", "turnEnded", "appClosed"]),
  result: Schema.NullOr(Schema.String),
});
export type Helper = typeof HelperSchema.Type;

/** An agent that worked on an application, as its runs name it, with the helpers it asked. */
export const WorkerSchema = Schema.Struct({
  agent: Schema.Struct({
    pi: Schema.optionalKey(Schema.Literal(true)),
    openCode: Schema.optionalKey(Schema.Literal(true)),
    cli: Schema.optionalKey(CliProviderSchema),
    accountName: Schema.NullOr(Schema.String),
    model: Schema.NullOr(Schema.String),
    effort: Schema.NullOr(Schema.String),
    serviceTier: Schema.NullOr(Schema.String),
  }),
  helpers: Schema.Array(HelperSchema),
});
