// What the last checks said of each provider, which the page shows until its own check answers, as
// T3 Code keeps its providers' status (providerStatusCache.ts).
import { Schema } from "effect";
import { ProviderOverviewSchema, SetupIdSchema } from "./providers.ts";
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
]);
export type KnownEntry = typeof KnownEntrySchema.Type;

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
