// The AI a new application goes to, as the page shows it when the person presses Send. The main
// process starts nothing when Settings names another by then (PROGRESS, Next 361).
import { type CliProvider, cliSearches } from "@applycalm/harness-bridge/cli/provider";
import { Schema } from "effect";
import type { Agent } from "./job.ts";
import { SentJobsSchema } from "./sent-job.ts";
import { SetupIdSchema } from "./providers.ts";
import { type SavedSearch, SearchIdSchema } from "./searches.ts";
import {
  AgentSchema,
  CliProviderSchema,
  cliOf,
  FallbackSchema,
  type Settings,
} from "./settings.ts";

export const ShownAgentSchema = Schema.Struct({
  provider: Schema.Union([Schema.Literals(["codex", "opencode", "pi"]), CliProviderSchema]),
  /** The model the page names, or null for Codex, whose model it does not name. */
  model: Schema.NullOr(Schema.String.check(Schema.isMaxLength(300))),
  /** The setup the person added, whose account gets the details. Codex's is not named either. */
  account: Schema.optionalKey(SetupIdSchema),
});
export type ShownAgent = typeof ShownAgentSchema.Type;

/** The fallback agent, whole, as the page names it in place of the one at its usage limit. */
export const ToFallbackSchema = Schema.Struct({
  fallback: FallbackSchema,
  /** The one at its limit, which would start the application otherwise. */
  instead: AgentSchema,
  /** The one at its limit where the person picked it on the page, in place of a search's own. */
  picked: Schema.optionalKey(FallbackSchema),
});
export type ToFallback = typeof ToFallbackSchema.Type;

/** The agent the person picked on the page, whole, in place of a job search's own. */
export const ToPickedSchema = Schema.Struct({ picked: FallbackSchema });
/** An agent the page names itself, where neither the job search nor Settings does. */
const ToNamedSchema = Schema.Union([ToFallbackSchema, ToPickedSchema]);
export type ToNamed = typeof ToNamedSchema.Type;

export const StartJobSchema = Schema.Struct({
  sent: SentJobsSchema,
  to: Schema.Union([ShownAgentSchema, ToFallbackSchema, ToPickedSchema]),
  /** The job search the new application starts in, or null for none. */
  search: Schema.NullOr(SearchIdSchema),
});
/** Where Save this job puts the shown page, and the agent the page names itself, if any. */
export const SaveTabJobSchema = Schema.Struct({
  search: Schema.NullOr(SearchIdSchema),
  to: Schema.optional(ToNamedSchema),
});
export type SaveTabJob = typeof SaveTabJobSchema.Type;
export type StartJob = typeof StartJobSchema.Type;

/** What names the AI of a new application, in Settings or in a job search's own agent. */
export type StartsWith = Pick<Settings, "piModel" | "openCode" | "cliModel" | "agentSetup">;

/** The AI a new application starts with in `search`, which can have its own, or in none. */
export function startsWith(settings: Settings, search: SavedSearch | undefined): StartsWith {
  return search?.ownAgent === true ? startsWithAgent(search.agent) : settings;
}

/** What names `agent` as the AI of a new application. */
export function startsWithAgent({ pi, openCode, cli, model, account }: Agent): StartsWith {
  if (model === null) return {};
  const setup = account === null ? {} : { agentSetup: account };
  if (pi) return { piModel: model, ...setup };
  if (openCode) return { openCode: { source: "direct", model }, ...setup };
  return cli ? { cliModel: model, ...setup } : {};
}

/** The AI a new application starts with, as the new-application page names it. */
export function shownAgentOf({
  piModel,
  openCode,
  cliModel,
  agentSetup: account,
}: StartsWith): ShownAgent {
  const cli = cliOf(cliModel);
  const setup = account === undefined ? {} : { account };
  if (piModel !== undefined) return { provider: "pi", model: piModel, ...setup };
  if (openCode !== undefined) return { provider: "opencode", model: openCode.model, ...setup };
  if (cli !== undefined && cliModel !== undefined)
    return { provider: cli, model: cliModel, ...setup };
  return { provider: "codex", model: null };
}

/** Whether the agent works only from a job link, as it can't search for a job named in words. */
export const linkOnly = ({ pi, cli }: { pi?: true; cli?: CliProvider | undefined }): boolean =>
  pi === true || (cli !== undefined && !cliSearches(cli));

/**
 * The model a retry names, so another agent never takes words the person sent to this one. An
 * application with a job link needs none, and Codex and Pi name none.
 */
export const searchModelOf = (
  { openCode, cli, model }: Pick<Agent, "openCode" | "cli" | "model">,
  sourceUrl: string | null,
): string | null => (sourceUrl === null && (openCode || cli) ? model : null);

export const sameAgent = (one: ShownAgent, other: ShownAgent): boolean =>
  one.provider === other.provider && one.model === other.model && one.account === other.account;
