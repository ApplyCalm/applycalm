// Shared schemas for Settings' Providers: each AI harness ApplyCalm finds, where, and its state.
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
export const ReturnScanSchema = Schema.Literals(["pi", "others"]);
export type ReturnScan = typeof ReturnScanSchema.Type;
export const parseProviderId = Schema.decodeUnknownSync(ProviderIdSchema);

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
