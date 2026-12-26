// Shared schemas for Settings' Providers: each AI harness ApplyCalm finds, where, and its state.
import { type CliProvider, cliProviders } from "@applycalm/harness-bridge/cli/provider";
import { signInMethods } from "@applycalm/harness-bridge/cli/sign-in";
import { Schema } from "effect";

/**
 * The providers Settings lists, in its order. The owner chose the first five on 2026-12-06 and
 * took the agent's word on Kiro and Pi. Cursor is Grok Build now, so it has no row of its own.
 */
export const PROVIDER_IDS = [
  "codex",
  "claude",
  "antigravity",
  "opencode",
  "grok",
  "kiro",
  "pi",
] as const;
export const ProviderIdSchema = Schema.Literals(PROVIDER_IDS);
export type ProviderId = typeof ProviderIdSchema.Type;

/** The id of a setup the person added to a provider, which ApplyCalm makes: its name and a UUID. */
export const SetupIdSchema = Schema.String.check(
  Schema.isPattern(
    /^(?:codex|claude|antigravity|opencode|grok|kiro|pi)-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/,
  ),
);
/** What one setup's tool is kept and asked under: the provider's id for its own, or a setup's id. */
export type ToolKey = string;

export const ToolKeySchema = Schema.Union([ProviderIdSchema, SetupIdSchema]);

/** The setup `key` names, or null for the provider's own. */
export const accountOfKey = (key: ToolKey): string | null =>
  PROVIDER_IDS.some((id) => id === key) ? null : key;

/** The provider whose setup `key` names, or undefined for the name of none. */
export const providerOfKey = (key: ToolKey): ProviderId | undefined =>
  PROVIDER_IDS.find((id) => key === id || key.startsWith(`${id}-`));

interface RunsOn {
  readonly pi?: true;
  readonly openCode?: true;
  readonly cli?: CliProvider;
}

/** The provider an agent runs on, as a run and the page name the agent. */
export const providerOf = ({ pi, openCode, cli }: RunsOn): ProviderId =>
  pi ? "pi" : openCode ? "opencode" : (cli ?? "codex");
export const ReturnScanSchema = Schema.Literals(["pi", "others"]);
export type ReturnScan = typeof ReturnScanSchema.Type;

/**
 * Where the command line tool was found: on the PATH, in the folder the vendor's install script
 * uses, inside the vendor's desktop app, or at the path the person set.
 */
export const FoundInSchema = Schema.Literals(["path", "vendor", "desktopApp", "configured"]);
export type FoundIn = typeof FoundInSchema.Type;

export const ProviderOverviewSchema = Schema.Struct({
  id: ProviderIdSchema,
  /** The setup the person added, whose tool this is. Omitted for the provider's own. */
  account: Schema.optionalKey(SetupIdSchema),
  // "found" means the tool answered with its version, and ApplyCalm did not read its sign-in.
  state: Schema.Literals(["found", "missing", "error"]),
  version: Schema.String,
  binaryPath: Schema.NullOr(Schema.String),
  foundIn: Schema.NullOr(FoundInSchema),
  // The vendor's desktop app is on this computer, whether or not its tool was found.
  desktopApp: Schema.Boolean,
  // ApplyCalm can run the vendor's own install script for this provider.
  installable: Schema.Boolean,
});
export type ProviderOverview = typeof ProviderOverviewSchema.Type;

export const ProvidersOverviewSchema = Schema.Struct({
  providers: Schema.Array(ProviderOverviewSchema),
  checkedAt: Schema.String,
});
export type ProvidersOverview = typeof ProvidersOverviewSchema.Type;
export const parseProvidersOverview = Schema.decodeUnknownSync(ProvidersOverviewSchema);

export const ProviderInstallResultSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("installed"), overview: ProviderOverviewSchema }),
  Schema.Struct({ kind: Schema.Literal("failed") }),
  Schema.Struct({ kind: Schema.Literal("cancelled") }),
]);
export type ProviderInstallResult = typeof ProviderInstallResultSchema.Type;
export const parseProviderInstallResult = Schema.decodeUnknownSync(ProviderInstallResultSchema);

const ofSetup = { account: Schema.optionalKey(SetupIdSchema) };
/** Refuses the setup of another provider, whose id would otherwise run the provider's own. */
export const setupOfProvider = Schema.makeFilter(
  ({ provider, account }: { readonly provider: ProviderId; readonly account?: string }) =>
    account === undefined || providerOfKey(account) === provider,
);
/** A setup the person added to `provider`. */
export const setupIdOf = (provider: ProviderId) =>
  SetupIdSchema.check(Schema.makeFilter((id) => providerOfKey(id) === provider));
/** One setup of a provider with a sign-in of its own tool, by its key. */
export const CliKeySchema = Schema.Union([Schema.Literals(cliProviders), SetupIdSchema]).check(
  Schema.makeFilter((key) => cliProviders.some((id) => id === providerOfKey(key))),
);

/** A sign-in with the provider's own tool. A method is Claude Code's, beside its first choice. */
export const ProviderSignInSchema = Schema.Struct({
  provider: Schema.Literals(cliProviders),
  ...ofSetup,
  method: Schema.optionalKey(Schema.Literals(signInMethods)),
}).check(setupOfProvider);
export type ProviderSignIn = typeof ProviderSignInSchema.Type;

/**
 * Where a running sign-in stands. The page gets the site's name and never the link, which main
 * opens or copies. `opened` is null while the tool opens the page itself.
 */
export const ProviderSignInPageSchema = Schema.Struct({
  provider: Schema.Literals(cliProviders),
  ...ofSetup,
  site: Schema.NullOr(Schema.String),
  code: Schema.NullOr(Schema.String),
  opened: Schema.NullOr(Schema.Boolean),
});
export type ProviderSignInPage = typeof ProviderSignInPageSchema.Type;
export const parseProviderSignInPage = Schema.decodeUnknownSync(ProviderSignInPageSchema);

/** `unconfirmed` means the tool said it finished, and then could not show the account. */
export const ProviderSignInResultSchema = Schema.Literals([
  "signedIn",
  "unconfirmed",
  "cancelled",
  "expired",
  "failed",
  "missing",
]);
export type ProviderSignInResult = typeof ProviderSignInResultSchema.Type;
export const parseProviderSignInResult = Schema.decodeUnknownSync(ProviderSignInResultSchema);

export const ProviderSignOutResultSchema = Schema.Literals(["signedOut", "busy", "failed"]);
export type ProviderSignOutResult = typeof ProviderSignOutResultSchema.Type;
export const parseProviderSignOutResult = Schema.decodeUnknownSync(ProviderSignOutResultSchema);
