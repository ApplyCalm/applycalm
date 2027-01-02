// What the last checks said of each provider, which the page shows until its own check answers, as
// T3 Code keeps its providers' status (providerStatusCache.ts).
import { Schema } from "effect";
import { ProviderIdSchema, ProviderOverviewSchema, SetupIdSchema } from "./providers.ts";
import {
  CliCatalogSchema,
  CliProviderSchema,
  CodexAccountRefSchema,
  OpenCodeModels,
  PiModels,
} from "./settings.ts";
import { CodexOverviewSchema } from "./settings-info.ts";

// The email and the plan stay in memory, and the id of a sign-in counts for one run of the app.
const { details: _details, defaultId: _defaultId, ...kept } = CodexOverviewSchema.fields;

/** The setup the person added that an answer is of, or the provider's own. */
const ofSetup = { account: Schema.optionalKey(SetupIdSchema) };

/** One answer of one check: a tool's own, a Codex account's, or a tool's list of models. */
export const KnownEntrySchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("tool"),
    overview: ProviderOverviewSchema,
    checkedAt: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("codex"),
    account: CodexAccountRefSchema,
    overview: Schema.Struct(kept),
  }),
  Schema.Struct({
    kind: Schema.Literal("cli"),
    provider: CliProviderSchema,
    ...ofSetup,
    catalog: CliCatalogSchema,
  }),
  Schema.Struct({ kind: Schema.Literal("pi"), ...ofSetup, models: PiModels }),
  Schema.Struct({ kind: Schema.Literal("openCode"), ...ofSetup, models: OpenCodeModels }),
  /** A run that could not start, which tells of the setup with no check of it. */
  Schema.Struct({
    kind: Schema.Literal("refused"),
    provider: ProviderIdSchema,
    ...ofSetup,
    why: Schema.Literals(["missing", "signedOut"]),
    /** Whose key was missing, as Pi and OpenCode take one for each company whose models they run. */
    vendor: Schema.optionalKey(Schema.String),
  }),
]);
export type KnownEntry = typeof KnownEntrySchema.Type;

/** Why a setup can't run: its tool is missing, or nobody is signed in to it. */
export type Trouble = Extract<KnownEntry, { readonly kind: "refused" }>["why"];

export const troubleOf = (state: string | undefined): Trouble | undefined =>
  state === "missing" || state === "signedOut" ? state : undefined;

/** Why `entry` says that its setup can't run, if it does. */
export function troubleIn(entry: KnownEntry): Trouble | undefined {
  if (entry.kind === "refused") return entry.why;
  if (entry.kind === "cli") return troubleOf(entry.catalog.state);
  return "overview" in entry ? troubleOf(entry.overview.state) : undefined;
}

/**
 * Whether `entry` shows that someone is signed in, or for Pi and OpenCode that `vendor`'s key is
 * there. A check that failed shows neither that nor the opposite.
 */
export function showsSignIn(entry: KnownEntry, vendor?: string): boolean {
  // Codex can name the account and then fail to list its models.
  if (entry.kind === "codex") return entry.overview.signedIn;
  if (entry.kind === "cli") return entry.catalog.state === "models";
  if (!("models" in entry) || vendor === undefined) return false;
  return entry.models.some(({ id }) => id.startsWith(`${vendor}/`));
}

export const KnownProvidersSchema = Schema.Array(KnownEntrySchema);
export type KnownProviders = typeof KnownProvidersSchema.Type;
export const parseKnownProviders = Schema.decodeUnknownSync(KnownProvidersSchema);

/** The IPC channels behind `KnownProvidersBridge`. */
export const KNOWN_CHANNELS = {
  get: "settings:providers-known",
  changed: "settings:providers-known-changed",
} as const;

export interface KnownProvidersBridge {
  /** What the last checks said, kept from before the app closed too. It checks nothing. */
  readonly getKnownProviders: () => Promise<KnownProviders>;
  /** Hears all that is known each time a check answers. */
  readonly onKnownProviders: (listener: (known: KnownProviders) => void) => () => void;
}
