// The models the person typed beside those each provider lists, for every list and menu of the page.
import { use } from "react";
import { type CustomModel, typedName, withCustom } from "../shared/custom-models.ts";
import type { MenuModels } from "../shared/menu-models.ts";
import { providerOfKey, type ToolKey } from "../shared/providers.ts";
import type { CodexOverview } from "../shared/settings-info.ts";
import { MenuModelsContext } from "./menu-models.ts";

type Custom = readonly CustomModel[];

interface Leveled {
  readonly id: string;
  readonly name: string;
  readonly reasoningEfforts?: readonly string[] | undefined;
}

/**
 * `listed` with the person's own models, which name no reasoning level. An empty list says that
 * nobody is signed in, and no typed model changes that.
 */
export function andCustom<T extends Leveled>(
  key: ToolKey,
  listed: readonly T[],
  custom: Custom,
): readonly (T | (Leveled & { readonly reasoningEfforts: readonly [] }))[] {
  const provider = providerOfKey(key);
  if (provider === undefined || listed.length === 0 || custom.length === 0) return listed;
  return withCustom<T | (Leveled & { readonly reasoningEfforts: readonly [] })>(
    provider,
    listed,
    custom,
    (model) => ({ ...model, reasoningEfforts: [] }),
  );
}

/** Joins the models typed for a setup to those it lists. */
export function useAndCustom() {
  const { customOf } = use(MenuModelsContext);
  return <T extends Leveled>(key: ToolKey, listed: readonly T[]) =>
    andCustom(key, listed, customOf(key));
}

/** What the person called a model of a setup, which shows before the tool's own list is there too. */
export function useGivenNames() {
  const { customOf } = use(MenuModelsContext);
  return (key: ToolKey, model: string | null) => customOf(key).find(({ id }) => id === model)?.name;
}

/** What a check of Codex says, with the person's own models beside those it lists. */
export function andCustomCodex(view: CodexOverview, custom: Custom): CodexOverview {
  if (view.models.length === 0 || custom.length === 0) return view;
  const options = view.models.map((model) => ({ ...model, name: model.displayName }));
  const models = withCustom("codex", options, custom, ({ id, name }) => ({
    id,
    name,
    displayName: name,
    isDefault: false,
    efforts: [],
    defaultEffort: null,
    speeds: [],
    defaultSpeed: "default",
  }));
  return { ...view, models: models.map(({ name: _name, ...model }) => model) };
}

/** A provider's menu entry without the model `id`, which it lists no more. */
export const withoutModel = (entry: MenuModels, id: string): MenuModels => ({
  ...entry,
  hidden: entry.hidden.filter((one) => one !== id),
  order: entry.order.filter((one) => one !== id),
});

/** What the page calls a model the person typed. */
export const calledIn = (key: ToolKey, { id, name }: CustomModel): string => {
  const provider = providerOfKey(key);
  return name ?? (provider === undefined ? id : typedName(provider, id));
};
