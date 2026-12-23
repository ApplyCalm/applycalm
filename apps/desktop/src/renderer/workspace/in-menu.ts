// The agent menu's models as the person listed them in Settings: hidden ones left out, the rest in
// the person's order.
import { use } from "react";
import { inOrder, type MenuModels } from "../../shared/menu-models.ts";
import { MenuModelsContext } from "../menu-models.ts";
import type { FavoriteModel } from "./model-favorites.ts";
import { isCodexSource, sourceOf } from "./pending-picks.ts";
import type { Item, ItemGroup, ModelProps } from "./picker-models.ts";

/** The model Settings sets for new applications with a provider. Codex's own row stands for its. */
function configured(source: string, props: ModelProps): string | undefined {
  if (source === "pi") return props.piModel;
  return source === "openCode" ? props.directModel : props.cliModel;
}

/**
 * The rows of `group` the menu lists. The provider's default comes first, and a model that is in
 * use or a favorite is listed even when hidden, as in T3 Code, or the menu would lack what it names.
 */
export function listed(
  group: ItemGroup,
  entries: readonly MenuModels[],
  stays: (item: Item) => boolean,
): ItemGroup {
  const source = isCodexSource(group.id) ? "codex" : group.id;
  const entry = entries.find((one) => one.source === source);
  if (entry === undefined) return group;
  const { hidden, order } = entry;
  const shown = group.items.filter(
    (item) => item.value === "" || !hidden.includes(item.value) || stays(item),
  );
  return { ...group, items: inOrder(shown, ({ value }) => value, ["", ...order]) };
}

/** `groups` as the person listed their models. */
export function useInMenu<T extends { readonly models: readonly ItemGroup[] }>(
  groups: T,
  props: ModelProps,
  favorites: readonly FavoriteModel[],
): T {
  const { entries } = use(MenuModelsContext);
  const current = sourceOf(props.agent);
  const stays = ({ source: { id }, value }: Item) =>
    (id === current && value === props.agent.model) ||
    value === configured(id, props) ||
    favorites.some((favorite) => favorite.source === id && favorite.model === value);
  return { ...groups, models: groups.models.map((group) => listed(group, entries, stays)) };
}
