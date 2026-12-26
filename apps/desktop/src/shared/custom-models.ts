// The models a person types for one setup of a provider, which the provider's own list lacks, as T3
// Code keeps them. The menus show them beside the listed ones, and the provider says whether it runs one.
import { isCliProvider } from "@applycalm/harness-bridge/cli/provider";
import { Schema } from "effect";
import type { ProviderId } from "./providers.ts";

/** The longest model or name the fields take, as the longest model a pick can name. */
export const MODEL_LENGTH = 200;
const MOST_MODELS = 100;

// Whole words with no space, no control character and nothing that could stand for an option.
const Id = Schema.String.check(
  Schema.isMaxLength(MODEL_LENGTH),
  Schema.isPattern(/^[a-zA-Z0-9][^\s\p{C}]*$/u),
);
const Name = Schema.String.check(
  Schema.isMaxLength(MODEL_LENGTH),
  Schema.isPattern(/^(?!\s)[^\p{Cc}\p{Zl}\p{Zp}]+(?<!\s)$/u),
);

export const CustomModelSchema = Schema.Struct({
  /** As a pick names it, such as `claude/opus`. */
  id: Id,
  /** What the person calls it. Omitted, the model itself. */
  name: Schema.optionalKey(Name),
});
export type CustomModel = typeof CustomModelSchema.Type;

export const CustomModelsSchema = Schema.Array(CustomModelSchema).check(
  Schema.isMaxLength(MOST_MODELS),
  Schema.makeFilter((models: readonly CustomModel[]) =>
    models.every(({ id }, index) => models.findIndex((other) => other.id === id) === index),
  ),
);

// Pi and OpenCode name each model with the service it belongs to.
const DIRECT = /^(?:openai|anthropic|mistral)\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,160}$/u;
const isId = Schema.is(Id);

/** Whether a pick of `provider` can name the model `id`. */
export function namesModelOf(provider: ProviderId, id: string): boolean {
  if (!isId(id)) return false;
  if (provider === "codex") return true;
  if (!isCliProvider(provider)) return DIRECT.test(id);
  return id.startsWith(`${provider}/`) && isId(id.slice(provider.length + 1));
}

/** The model as the person types it: a provider's own tool knows no `claude/` before it. */
export const typedName = (provider: ProviderId, id: string): string =>
  isCliProvider(provider) && id.startsWith(`${provider}/`) ? id.slice(provider.length + 1) : id;

/** The model the person's `text` names. */
export const modelIn = (provider: ProviderId, text: string): string =>
  isCliProvider(provider) ? `${provider}/${text.trim()}` : text.trim();

/** Why a typed model can't be added. */
export type ModelFault = "empty" | "unusable" | "listed" | "saved" | "full";

interface Lists {
  /** The models the provider lists. */
  readonly listed: readonly string[];
  /** Those the person typed before. */
  readonly custom: readonly CustomModel[];
}

export function modelFault(
  provider: ProviderId,
  text: string,
  { listed, custom }: Lists,
): ModelFault | undefined {
  if (text.trim() === "") return "empty";
  const id = modelIn(provider, text);
  if (!namesModelOf(provider, id)) return "unusable";
  if (custom.some((model) => model.id === id)) return "saved";
  if (listed.includes(id)) return "listed";
  return custom.length >= MOST_MODELS ? "full" : undefined;
}

/** `custom` with the model `id` called `text`, or by its own name where the text says no more. */
export const renamed = (
  provider: ProviderId,
  custom: readonly CustomModel[],
  id: string,
  text: string,
): readonly CustomModel[] =>
  custom.map((model) => {
    if (model.id !== id) return model;
    const name = text.trim();
    return name === "" || name === typedName(provider, id) ? { id } : { id, name };
  });

/** `listed`, and after them each of the person's own the list lacks, made by `made`. */
export const withCustom = <T extends { readonly id: string }>(
  provider: ProviderId,
  listed: readonly T[],
  custom: readonly CustomModel[],
  made: (model: { readonly id: string; readonly name: string }) => T,
): readonly T[] => [
  ...listed,
  ...custom
    .filter(({ id }) => !listed.some((model) => model.id === id))
    .map(({ id, name }) => made({ id, name: name ?? typedName(provider, id) })),
];
