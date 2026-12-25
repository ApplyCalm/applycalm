// The setups of a provider the person added beside its own, each with a name, a colour and a tool
// of its own, as T3 Code's provider instances. Codex's are its accounts, in `codexAccounts`.
import { Schema } from "effect";
import { type AccountLook, colourField, SetupNameSchema } from "./account-look.ts";
import { type ProviderId, providerOfKey, SetupIdSchema, type ToolKey } from "./providers.ts";
import type { Settings } from "./settings.ts";
import { ToolSetupSchema } from "./tool-setup.ts";

/** The most setups of one provider Settings keeps, as many as Codex accounts. */
export const MAX_SETUPS = 20;

const SetupSchema = Schema.Struct({
  id: SetupIdSchema.check(Schema.makeFilter((id) => providerOfKey(id) !== "codex")),
  name: SetupNameSchema,
  ...colourField,
  tool: Schema.optionalKey(ToolSetupSchema),
});
export type Setup = typeof SetupSchema.Type;

const eachOnceAndFew = Schema.makeFilter((setups: readonly Setup[]) => {
  const counts = new Map<string | undefined, number>();
  for (const { id } of setups)
    counts.set(providerOfKey(id), (counts.get(providerOfKey(id)) ?? 0) + 1);
  const once = new Set(setups.map(({ id }) => id)).size === setups.length;
  return once && [...counts.values()].every((count) => count <= MAX_SETUPS);
});

export const setupFields = {
  setups: Schema.optionalKey(Schema.Array(SetupSchema).check(eachOnceAndFew)),
  /** The setup of the agent new applications start with. Omitted, the provider's own. */
  agentSetup: Schema.optionalKey(SetupIdSchema),
  /** The colour of each provider's own setup. That of the person's own Codex is in `ownCodex`. */
  ownColours: Schema.optionalKey(Schema.Record(Schema.String, colourField.colour.schema)),
};

/** A setup as the pickers and the lists name it. */
export type NamedSetup = Pick<Setup, "id" | "name"> & Pick<AccountLook, "colour">;

/** The setups the person added to `provider`, in the order they added them. */
export const setupsOf = (
  { setups = [], codexAccounts = [] }: Pick<Settings, "setups" | "codexAccounts">,
  provider: ProviderId,
): readonly NamedSetup[] =>
  provider === "codex" ? codexAccounts : setups.filter(({ id }) => providerOfKey(id) === provider);

/** The setup of `provider` Settings runs, or null for the provider's own. */
export function settingsSetup(settings: Settings, provider: ProviderId): string | null {
  const id = provider === "codex" ? settings.codexAccount : settings.agentSetup;
  return setupsOf(settings, provider).some((setup) => setup.id === id) ? (id ?? null) : null;
}

/** The setup `key` names, or undefined for a provider's own and for one that was removed. */
export function setupNamed(
  settings: Pick<Settings, "setups" | "codexAccounts">,
  key: ToolKey | null,
): NamedSetup | undefined {
  const provider = key === null ? undefined : providerOfKey(key);
  return provider && setupsOf(settings, provider).find(({ id }) => id === key);
}
