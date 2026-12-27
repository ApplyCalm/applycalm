// The level and speed each model had as the person picked another, as T3 Code remembers them.
import type { Agent } from "./job.ts";
import type { Settings } from "./settings.ts";

type Traits = Pick<Agent, "effort" | "serviceTier">;

/** A model of a setup, or of its provider's own. A null one is Codex's own. */
export const levelKey = (setup: string, model: string | null) => `${setup} ${model ?? ""}`;

/** What `model` ran at on `setup` as the person picked another. */
export const rememberedTraits = (
  { levels }: Settings,
  setup: string,
  model: string | null,
): Traits | undefined => levels?.[levelKey(setup, model)];

/** `settings` with the levels whose key `stays`. */
function levelsWhere(settings: Settings, stays: (key: string) => boolean): Settings {
  const { levels, ...rest } = settings;
  if (levels === undefined) return settings;
  const left = Object.entries(levels).filter(([key]) => stays(key));
  return left.length === 0 ? rest : { ...rest, levels: Object.fromEntries(left) };
}

/** `settings` without the levels of `models` on `setup`, which the person took out of its list. */
export function withoutLevels(settings: Settings, setup: string, models: readonly string[]) {
  const gone = new Set(models.map((model) => levelKey(setup, model)));
  return levelsWhere(settings, (key) => !gone.has(key));
}

/** `settings` without any level of `setup`, which the person removed or reset. */
export const withoutSetup = (settings: Settings, setup: string): Settings =>
  levelsWhere(settings, (key) => !key.startsWith(levelKey(setup, null)));
