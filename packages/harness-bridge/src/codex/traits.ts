// The reasoning efforts and speeds a model offers, read from its entry in the catalog a locked run
// starts from, as T3 Code reads them from `model/list`. Settings and the run use the same reading,
// so Settings shows what the run sends.
import { Data, Effect, Option, Schema } from "effect";
import { isTyped, typedSettings } from "./typed.ts";

export class PicturesUnsupported extends Data.TaggedError("PicturesUnsupported")<{}> {}

// Older versions omit the list. An explicit empty list rules out every input, including images.
const listsInputs = Schema.is(Schema.Array(Schema.String));
export const checkPictures = (inputs: unknown) =>
  listsInputs(inputs) && !inputs.includes("image")
    ? Effect.fail(new PicturesUnsupported())
    : Effect.void;

/** The speed Codex calls standard, which a turn may also name. */
export const STANDARD_SPEED = "default";
/** Delegates to Codex's own agents, which a locked run switches off (ARCHITECTURE §3.3). */
const DELEGATING_EFFORT = "ultra";

const Entry = Schema.Struct({
  default_reasoning_level: Schema.optionalKey(Schema.NullOr(Schema.String)),
  supported_reasoning_levels: Schema.optionalKey(
    Schema.Array(Schema.Struct({ effort: Schema.String })),
  ),
  service_tiers: Schema.optionalKey(
    Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String })),
  ),
  additional_speed_tiers: Schema.optionalKey(Schema.Array(Schema.String)),
  default_service_tier: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

export interface Speed {
  readonly id: string;
  readonly name: string;
}

export interface ModelTraits {
  readonly efforts: readonly string[];
  readonly defaultEffort: string | null;
  /** The speeds besides standard. */
  readonly speeds: readonly Speed[];
  readonly defaultSpeed: string;
}

/** The effort and speed a turn names. Codex uses its own for any it leaves out. */
export interface TurnChoice {
  readonly effort?: string;
  readonly serviceTier?: string;
}

/** What the person chose in Settings, which may name what the run's model does not offer. */
export interface ChosenTraits {
  readonly effort?: string | undefined;
  readonly serviceTier?: string | undefined;
}

const NONE: ModelTraits = { efforts: [], defaultEffort: null, speeds: [], defaultSpeed: "default" };

/**
 * The traits of a catalog entry. An entry that lists them in a shape this reading does not know
 * offers none, so a newer Codex loses the two choices and keeps its runs (owner: never lock a
 * Codex version).
 */
export function modelTraits(entry: unknown): ModelTraits {
  const read = Schema.decodeUnknownOption(Entry)(entry);
  if (Option.isNone(read)) return NONE;
  const listed = read.value;
  const efforts = (listed.supported_reasoning_levels ?? [])
    .map((level) => level.effort)
    .filter((effort) => effort !== DELEGATING_EFFORT);
  const tiers = listed.service_tiers ?? [];
  // As T3 Code does: the deprecated list, named by its ids, only when the catalog has no tiers.
  const speeds = tiers.length > 0 ? tiers.map(({ id, name }) => ({ id, name })) : fromIds(listed);
  const catalogSpeed = listed.default_service_tier ?? null;
  const defaultEffort = listed.default_reasoning_level ?? null;
  return {
    efforts,
    defaultEffort: defaultEffort !== null && efforts.includes(defaultEffort) ? defaultEffort : null,
    speeds,
    defaultSpeed: speeds.some((speed) => speed.id === catalogSpeed)
      ? (catalogSpeed ?? STANDARD_SPEED)
      : STANDARD_SPEED,
  };
}

const fromIds = (listed: typeof Entry.Type): Speed[] =>
  (listed.additional_speed_tiers ?? []).map((id) => ({ id, name: id }));

// A model that lists no speeds offers no Standard either, as T3 Code shows it no speed to pick.
const offersSpeed = (traits: ModelTraits, speed: string | null | undefined) =>
  traits.speeds.length > 0 &&
  (speed === STANDARD_SPEED || traits.speeds.some((offered) => offered.id === speed));

/** The part of the person's choice the run's model offers, which the turn sends. */
export function offeredChoice(traits: ModelTraits, chosen: ChosenTraits): TurnChoice {
  const { effort, serviceTier } = chosen;
  return {
    ...(effort !== undefined && traits.efforts.includes(effort) ? { effort } : {}),
    ...(serviceTier !== undefined && offersSpeed(traits, serviceTier) ? { serviceTier } : {}),
  };
}

/** `chosen` without what the person's launch arguments decide, which a turn's own would outrank. */
export const besidesTyped = (chosen: ChosenTraits, args: readonly string[] = []): ChosenTraits => {
  const typed = typedSettings(args);
  return {
    effort: isTyped(typed, "model_reasoning_effort") ? undefined : chosen.effort,
    serviceTier: isTyped(typed, "service_tier") ? undefined : chosen.serviceTier,
  };
};

/** The effort a run uses: the person's choice, then their Codex config's, then the model's. */
export function shownEffort(
  traits: ModelTraits,
  chosen: string | undefined,
  configured: string | null,
): string | null {
  const sent = offeredChoice(traits, { effort: chosen }).effort;
  if (sent !== undefined) return sent;
  if (configured !== null && traits.efforts.includes(configured)) return configured;
  return traits.defaultEffort;
}

/** The speed a run uses, reading a config's `fast` as the Fast tier, as T3 Code does. */
export function shownSpeed(
  traits: ModelTraits,
  chosen: string | undefined,
  configured: string | null,
): string {
  const sent = offeredChoice(traits, { serviceTier: chosen }).serviceTier;
  if (sent !== undefined) return sent;
  const named = configured === "fast" && !offersSpeed(traits, "fast") ? "priority" : configured;
  return offersSpeed(traits, named) ? (named ?? STANDARD_SPEED) : traits.defaultSpeed;
}
