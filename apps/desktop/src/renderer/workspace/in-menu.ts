// The agent menu's models as the person listed them in Settings: hidden ones left out, the rest in
// the person's order.
import { use } from "react";
import type { Agent } from "../../shared/job.ts";
import { hiddenOf, inOrder, type MenuModels, type MenuSource } from "../../shared/menu-models.ts";
import { MenuModelsContext } from "../menu-models.ts";
import type { FavoriteModel } from "./model-favorites.ts";
import { sourceOf } from "./pending-picks.ts";
import type { Item, ItemGroup, ModelProps } from "./picker-models.ts";
import { entrySource } from "./sources.ts";

/** Why the menu lists a model even when the person hid it. */
export type Stays = "default" | "inUse" | "favorite" | "custom";

/**
 * Why a model of a source stays in the menu, as in T3 Code, or the menu would lack what it names:
 * Settings names it for new applications, the application runs on it, it is a favorite, or the person
 * typed it. With no model picked, that is the provider's `own`, and with none named, Codex's.
 */
export function staysIn(
  defaults: ReadonlyMap<string, string>,
  agent: Agent | undefined,
  favorites: readonly FavoriteModel[],
  isCustom: (source: MenuSource, model: string) => boolean = () => false,
): (source: string, model: string, own?: boolean) => Stays | undefined {
  return (id, model, own = false) => {
    const source = entrySource(id);
    const names = (named: string | null) => (named === null ? own : named === model);
    const starts = defaults.size === 0 ? source === "codex" && own : defaults.get(source) === model;
    if (starts) return "default";
    if (agent !== undefined && entrySource(sourceOf(agent)) === source && names(agent.model))
      return "inUse";
    const starred = favorites.some(
      (favorite) => favorite.model === model && entrySource(favorite.source) === source,
    );
    if (starred) return "favorite";
    return isCustom(source, model) ? "custom" : undefined;
  };
}

/** The rows of `group` the menu lists. The provider's default row comes first and always stays. */
export function listed(
  group: ItemGroup,
  entries: readonly MenuModels[],
  stays: (item: Item) => boolean,
): ItemGroup {
  const entry = entries.find((one) => one.source === entrySource(group.id));
  if (entry === undefined) return group;
  const models = group.items.filter(({ value }) => value !== "");
  const staying = new Set(models.filter(stays).map(({ value }) => value));
  const ids = models.map(({ value }) => value);
  const hidden = hiddenOf(ids, entry, (id) => staying.has(id));
  const shown = group.items.filter(({ value }) => value === "" || !hidden.includes(value));
  return { ...group, items: inOrder(shown, ({ value }) => value, ["", ...entry.order]) };
}

/** `groups` as the person listed their models. */
export function useInMenu<T extends { readonly models: readonly ItemGroup[] }>(
  groups: T,
  { agent }: ModelProps,
  favorites: readonly FavoriteModel[],
): T {
  const { entries, defaults, isCustom } = use(MenuModelsContext);
  const why = staysIn(defaults, agent, favorites, isCustom);
  const stays = ({ source, value, own }: Item) => why(source.id, value, own) !== undefined;
  return { ...groups, models: groups.models.map((group) => listed(group, entries, stays)) };
}
