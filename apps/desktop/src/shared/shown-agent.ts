// The AI a new application goes to, as the page shows it when the person presses Send. The main
// process starts nothing when Settings names another by then (PROGRESS, Next 361).
import { Schema } from "effect";
import { SentLinkSchema } from "./job.ts";
import { SearchIdSchema } from "./searches.ts";
import { CliProviderSchema, cliOf, type Settings } from "./settings.ts";

export const ShownAgentSchema = Schema.Struct({
  provider: Schema.Union([Schema.Literals(["codex", "opencode", "pi"]), CliProviderSchema]),
  /** The model the page names, or null for Codex, whose model it does not name. */
  model: Schema.NullOr(Schema.String.check(Schema.isMaxLength(300))),
});
export type ShownAgent = typeof ShownAgentSchema.Type;

export const StartJobSchema = Schema.Struct({
  sent: SentLinkSchema,
  to: ShownAgentSchema,
  /** The job search the new application starts in, or null for none. */
  search: Schema.NullOr(SearchIdSchema),
});
export type StartJob = typeof StartJobSchema.Type;

/** The AI Settings gives a new application, as the new-application page names it. */
export function shownAgentOf({ piModel, openCode, cliModel }: Settings): ShownAgent {
  const cli = cliOf(cliModel);
  if (piModel !== undefined) return { provider: "pi", model: piModel };
  if (openCode !== undefined) return { provider: "opencode", model: openCode.model };
  if (cli !== undefined && cliModel !== undefined) return { provider: cli, model: cliModel };
  return { provider: "codex", model: null };
}

export const sameAgent = (one: ShownAgent, other: ShownAgent): boolean =>
  one.provider === other.provider && one.model === other.model;
