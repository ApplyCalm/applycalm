// The usage limits of the person's AI accounts, as their tools told of them, and the application
// that goes on by itself once one resets (T3_FEATURES §2 and §3).
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import { Schema } from "effect";
import { ApplicationIdSchema, NamedAgentSchema } from "./job.ts";
import { SearchIdSchema } from "./searches.ts";
import { FallbackSchema } from "./settings.ts";
import { ShownAgentSchema } from "./shown-agent.ts";

/** One limit, as the bridge hears it (harness-bridge, usage-limits.ts). */
export const LimitWindowSchema = Schema.Struct({
  /** How long the limit counts, or null when the tool did not say. */
  minutes: Schema.NullOr(Schema.Number),
  usedPercent: Schema.Number,
  resetsAt: Schema.optionalKey(Schema.String),
  /** Work goes on once all of it is used, as the person pays for more on top of the plan. */
  goesOn: Schema.optionalKey(Schema.Literal(true)),
});

/** What one account told of its limits since the app started. */
const AccountLimitsSchema = Schema.Struct({
  provider: ShownAgentSchema.fields.provider,
  /** The Codex account or the setup the person added, or null for the provider's own. */
  account: Schema.NullOr(Schema.String),
  windows: Schema.Array(
    Schema.Struct({
      ...LimitWindowSchema.fields,
      /** When it told of this one last, as a tool can tell of one at a time. */
      heardAt: Schema.String,
    }),
  ),
  /** When it told last that the person pays for usage past the limits, unless one stopped it since. */
  paidAt: Schema.optionalKey(Schema.String),
});
export type AccountLimits = typeof AccountLimitsSchema.Type;
export const parseLimits = Schema.decodeUnknownSync(Schema.Array(AccountLimitsSchema));

/** The IPC channels of the limits. bridge.ts holds the others. */
export const LIMIT_CHANNELS = {
  get: "limits:get",
  wait: "limits:wait",
  callOff: "limits:call-off",
  changed: "limits:changed",
  standIn: "limits:stand-in",
  goOnWith: "limits:go-on-with",
  fallbackShares: "limits:fallback-shares",
} as const;

/** An application and the run its page shows, which ended at the limit. */
export const LimitAskSchema = Schema.Struct({
  application: ApplicationIdSchema,
  run: Schema.Int,
});
export type LimitAsk = typeof LimitAskSchema.Type;

/** The fallback agent that starts a new application, as the account of `agent` is at its limit. */
const StandInSchema = Schema.Struct({
  agent: NamedAgentSchema,
  fallback: NamedAgentSchema,
  resetsAt: Schema.String,
});
export type StandIn = typeof StandInSchema.Type;
export const parseStandIn = Schema.decodeUnknownSync(Schema.NullOr(StandInSchema));
/** The job search of a new application, or null for none, and the agent picked on its page. */
export const StandInAskSchema = Schema.Struct({
  search: Schema.NullOr(SearchIdSchema),
  picked: Schema.optionalKey(FallbackSchema),
});
export type StandInAsk = typeof StandInAskSchema.Type;

/** The person's press that gives an application to the fallback agent their page named. */
export const GoOnWithSchema = Schema.Struct({ ...LimitAskSchema.fields, fallback: FallbackSchema });
export type GoOnWith = typeof GoOnWithSchema.Type;

/** What the page does with the limits, beside the other calls of the bridge. */
export interface LimitBridge {
  readonly getLimits: () => Promise<readonly AccountLimits[]>;
  /**
   * The person's yes to go on with an application by itself once the limit its shown run ended at
   * resets. False means that nothing waits, as when a later run began or another agent is picked.
   */
  readonly waitForReset: (ask: LimitAsk) => Promise<boolean>;
  readonly callOffWait: (application: string) => Promise<void>;
  /** Who starts a new application in `search` in place of its agent, or null while none has to. */
  readonly standIn: (ask: StandInAsk) => Promise<StandIn | null>;
  /** Makes the fallback agent the application's own. False when Settings names another by now. */
  readonly goOnWith: (ask: GoOnWith) => Promise<boolean>;
  /** Whether the fallback agent stops at the same limit as the agent of Settings. */
  readonly fallbackShares: () => Promise<boolean>;
  /** Tells that a sign-in or a sign-out changed whose limits they are. */
  readonly onLimitsChanged: (listener: () => void) => () => void;
}

/** What names the account an agent uses, as a run and the page name the agent. */
export interface LimitedAgent {
  readonly account: string | null;
  readonly model: string | null;
  readonly pi?: true;
  readonly openCode?: true;
  readonly cli?: CliProvider;
}

/** Whether both agents spend the same account's limit, whatever model of it they run. */
export function sameLimit(one: LimitedAgent, other: LimitedAgent): boolean {
  // Pi and OpenCode reach several vendors, each with a key of its own.
  const vendor = ({ pi, openCode, model }: LimitedAgent) =>
    pi || openCode ? model?.split("/")[0] : undefined;
  return (
    one.pi === other.pi &&
    one.openCode === other.openCode &&
    one.cli === other.cli &&
    one.account === other.account &&
    vendor(one) === vendor(other)
  );
}
