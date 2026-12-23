// Shared schemas for Settings Codex setup, confirmed employer sites, diagnostics, and workspace export.
import { Schema } from "effect";
import { CodexPlanSchema } from "./codex-plan.ts";
import { CodexAccountIdSchema, CodexAccountRefSchema } from "./settings.ts";

export const CodexStatusSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("ready"), version: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("missing") }),
]);
export type CodexStatus = typeof CodexStatusSchema.Type;
export const parseCodexStatus = Schema.decodeUnknownSync(CodexStatusSchema);

/** A model a locked run can start, with the efforts and speeds its catalog entry offers. */
export const CodexModelOptionSchema = Schema.Struct({
  id: Schema.String,
  displayName: Schema.String,
  isDefault: Schema.Boolean,
  efforts: Schema.Array(Schema.String),
  defaultEffort: Schema.NullOr(Schema.String),
  speeds: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
  defaultSpeed: Schema.String,
});
export type CodexModelOption = typeof CodexModelOptionSchema.Type;

/**
 * Who the account is, which Codex tells once the person asked to see it. Each is null when Codex
 * gave none. It stays in memory, and never goes to a log, the diagnostics or the settings.
 */
const CodexDetailsSchema = Schema.Struct({
  email: Schema.NullOr(Schema.String),
  plan: Schema.NullOr(CodexPlanSchema),
});

export const CodexOverviewSchema = Schema.Struct({
  defaultId: Schema.optionalKey(Schema.String),
  defaultAliases: Schema.optionalKey(Schema.Array(CodexAccountIdSchema)),
  /** A changed folder invalidates the account details shown in Settings (ARCHITECTURE §3.4). */
  state: Schema.Literals(["ready", "signedOut", "missing", "error", "homeChanged"]),
  binaryPath: Schema.NullOr(Schema.String),
  configuredPath: Schema.NullOr(Schema.String),
  version: Schema.String,
  signedIn: Schema.Boolean,
  accountKind: Schema.NullOr(Schema.String),
  selectedModel: Schema.NullOr(Schema.String),
  activeModel: Schema.NullOr(Schema.String),
  /** The model Codex runs when ApplyCalm names none: its config's, then its default. */
  ownModel: Schema.NullOr(Schema.String),
  configuredEffort: Schema.NullOr(Schema.String),
  configuredServiceTier: Schema.NullOr(Schema.String),
  models: Schema.Array(CodexModelOptionSchema),
  checkedAt: Schema.String,
  /** Codex said files it needs to start are missing, as T3 Code's "Reinstall needed" reads it. */
  missingFiles: Schema.Boolean,
  /** ApplyCalm can't use the default Codex folder. Codex may still read a sign-in there to clear. */
  folderUnusable: Schema.optionalKey(Schema.Literal(true)),
  /** The folder ApplyCalm keeps for a named account changed, so it started no Codex to check. */
  accountFolderChanged: Schema.optionalKey(Schema.Literal(true)),
  /** Codex said signed out, and its sign-in file in the folder is one this person can't open. */
  signInFileLocked: Schema.optionalKey(Schema.Literal(true)),
  details: Schema.optionalKey(CodexDetailsSchema),
});
export type CodexOverview = typeof CodexOverviewSchema.Type;
export const parseCodexOverview = Schema.decodeUnknownSync(CodexOverviewSchema);
export const parseCodexDefaultHolder = Schema.decodeUnknownSync(
  Schema.NullOr(CodexAccountIdSchema),
);

export const CodexSignInResultSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("signedIn"), overview: CodexOverviewSchema }),
  Schema.Struct({ kind: Schema.Literal("checkCancelled"), overview: CodexOverviewSchema }),
  Schema.Struct({
    kind: Schema.Literals(["cancelled", "failed"]),
    keyMayBill: Schema.optionalKey(Schema.Literal(true)),
  }),
  Schema.Struct({
    kind: Schema.Literal("homeChanged"),
    overview: CodexOverviewSchema,
    keyMayBill: Schema.optionalKey(Schema.Literal(true)),
  }),
]);
export type CodexSignInResult = typeof CodexSignInResultSchema.Type;
export const parseCodexSignInResult = Schema.decodeUnknownSync(CodexSignInResultSchema);

export const CodexLoginTargetSchema = Schema.Struct({
  account: CodexAccountRefSchema,
  defaultId: Schema.NullOr(Schema.String.check(Schema.isMaxLength(36))),
});
export const CodexSignOutResultSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("busy") }),
  Schema.Struct({ kind: Schema.Literal("signedOut"), overview: CodexOverviewSchema }),
  Schema.Struct({ kind: Schema.Literal("homeChanged"), overview: CodexOverviewSchema }),
  Schema.Struct({
    kind: Schema.Literal("failed"),
    overview: Schema.optionalKey(CodexOverviewSchema),
  }),
]);
export type CodexSignOutResult = typeof CodexSignOutResultSchema.Type;
export const parseCodexSignOutResult = Schema.decodeUnknownSync(CodexSignOutResultSchema);

/** The longest OpenAI API key the field takes, as T3 Code's. */
export const API_KEY_MOST = 16_384;

/**
 * A sign-in to `account`'s Codex with an OpenAI API key, trimmed as T3 Code's. The key stays
 * redacted in main, so no refusal, log or print of the call shows it.
 */
export const CodexKeySignInSchema = Schema.Struct({
  ...CodexLoginTargetSchema.fields,
  apiKey: Schema.RedactedFromValue(
    Schema.Trim.check(Schema.isNonEmpty(), Schema.isMaxLength(API_KEY_MOST)),
  ),
});

/** The browser opened the page or failed to open it. Null means the link expired in main. */
export const CodexSignInPageSchema = Schema.Struct({
  account: CodexAccountRefSchema,
  opened: Schema.NullOr(Schema.Boolean),
});
export type CodexSignInPage = typeof CodexSignInPageSchema.Type;
export const parseCodexSignInPage = Schema.decodeUnknownSync(CodexSignInPageSchema);

/** What became of the sign-in's link: no sign-in has one once it ended or was cancelled. */
export const CodexSignInLinkResultSchema = Schema.Literals([
  "opened",
  "notOpened",
  "copied",
  "notCopied",
  "ended",
]);
export type CodexSignInLinkResult = typeof CodexSignInLinkResultSchema.Type;
export const parseCodexSignInLinkResult = Schema.decodeUnknownSync(CodexSignInLinkResultSchema);

export const CodexBinaryChoiceSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("chosen"), path: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("cancelled") }),
]);
export type CodexBinaryChoice = typeof CodexBinaryChoiceSchema.Type;
export const parseCodexBinaryChoice = Schema.decodeUnknownSync(CodexBinaryChoiceSchema);

export const ConfirmedSiteSchema = Schema.Struct({
  id: Schema.String,
  applicationId: Schema.String,
  domain: Schema.String,
  company: Schema.NullOr(Schema.String),
  roleTitle: Schema.NullOr(Schema.String),
  confirmedAt: Schema.String,
});
export type ConfirmedSite = typeof ConfirmedSiteSchema.Type;
export const parseConfirmedSites = Schema.decodeUnknownSync(Schema.Array(ConfirmedSiteSchema));

export const SiteIdSchema = Schema.String.check(Schema.isPattern(/^[1-9]\d{0,8}$/));

export const ExportResultSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("exported"), folder: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("cancelled") }),
]);
export type ExportResult = typeof ExportResultSchema.Type;
export const parseExportResult = Schema.decodeUnknownSync(ExportResultSchema);

export const parseDiagnosticsText = Schema.decodeUnknownSync(Schema.String);
