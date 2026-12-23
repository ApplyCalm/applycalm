// The models the person starred, as the agent menu lists them.
import type { FavoriteModel, useFavorites } from "./model-favorites.ts";
import { isCodexSource } from "./pending-picks.ts";
import type { Item, ItemGroup } from "./picker-models.ts";

export const favoriteOf = (item: Item): FavoriteModel => ({
  source: item.source.id,
  model: item.value,
});

function starredItems(group: ItemGroup, favorites: ReturnType<typeof useFavorites>) {
  if (isCodexSource(group.id)) return group.items.filter((item) => favorites.has(favoriteOf(item)));
  // Keep the keyboard on the same favorite when discovery returns a different order.
  const items = new Map(group.items.map((item) => [item.value, item]));
  const order = favorites.entries.flatMap((one) => (one.source === group.id ? one.model : []));
  return [...new Set(order)].flatMap((model) => items.get(model) ?? []);
}

export const starredGroups = (
  groups: readonly ItemGroup[],
  favorites: ReturnType<typeof useFavorites>,
) =>
  groups
    .map((group) => ({ ...group, items: starredItems(group, favorites) }))
    .filter((group) => group.items.length > 0);
