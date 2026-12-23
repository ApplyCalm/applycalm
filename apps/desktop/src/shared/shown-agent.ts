// The AI a new application goes to, as the page shows it when the person presses Send. The main
// process starts nothing when Settings names another by then (PROGRESS, Next 361).
import { type CliProvider, cliSearches } from "@applycalm/harness-bridge/cli/provider";
import { Schema } from "effect";
import { SentLinkSchema } from "./job.ts";
import { type SavedSearch, SearchIdSchema } from "./searches.ts";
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

/** What names the AI of a new application, in Settings or in a job search's own agent. */
export type StartsWith = Pick<Settings, "piModel" | "openCode" | "cliModel">;

/** The AI a new application starts with in `search`, which can have its own, or in none. */
export function startsWith(settings: Settings, search: SavedSearch | undefined): StartsWith {
  if (search?.ownAgent !== true) return settings;
  const { pi, openCode, cli, model } = search.agent;
  if (model === null) return {};
  if (pi) return { piModel: model };
  if (openCode) return { openCode: { source: "direct", model } };
  return cli ? { cliModel: model } : {};
}

/** The AI a new application starts with, as the new-application page names it. */
export function shownAgentOf({ piModel, openCode, cliModel }: StartsWith): ShownAgent {
  const cli = cliOf(cliModel);
  if (piModel !== undefined) return { provider: "pi", model: piModel };
  if (openCode !== undefined) return { provider: "opencode", model: openCode.model };
  if (cli !== undefined && cliModel !== undefined) return { provider: cli, model: cliModel };
  return { provider: "codex", model: null };
}

/** Whether the agent works only from a job link, as it can't search for a job named in words. */
export const linkOnly = ({ pi, cli }: { pi?: true; cli?: CliProvider | undefined }): boolean =>
  pi === true || (cli !== undefined && !cliSearches(cli));

export const sameAgent = (one: ShownAgent, other: ShownAgent): boolean =>
  one.provider === other.provider && one.model === other.model;
