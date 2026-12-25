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

/** A sign-in with the provider's own tool. A method is Claude Code's, beside its first choice. */
export const ProviderSignInSchema = Schema.Struct({
  provider: Schema.Literals(cliProviders),
  method: Schema.optionalKey(Schema.Literals(signInMethods)),
});
export type ProviderSignIn = typeof ProviderSignInSchema.Type;

/**
 * Where a running sign-in stands. The page gets the site's name and never the link, which main
 * opens or copies. `opened` is null while the tool opens the page itself.
 */
export const ProviderSignInPageSchema = Schema.Struct({
  provider: Schema.Literals(cliProviders),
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
