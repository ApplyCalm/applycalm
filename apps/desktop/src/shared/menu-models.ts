// Which of a provider's models the agent menu lists and in what order, as T3 Code keeps them. A
// provider the person changed nothing of has no entry, and its models stay as the provider lists them.
import { cliProviders } from "@applycalm/harness-bridge/cli/provider";
import { Schema } from "effect";

const MenuSource = Schema.Literals(["codex", "pi", "openCode", ...cliProviders]);
/** A provider of the agent menu. Codex's entry covers all its accounts. */
export type MenuSource = typeof MenuSource.Type;

const ModelIds = Schema.Array(
  Schema.String.check(Schema.isMaxLength(200), Schema.isPattern(/^[^\0\r\n]+$/)),
).check(Schema.isMaxLength(500));

export const MenuModelsSchema = Schema.Struct({
  source: MenuSource,
  /** The models left out of the menu. */
  hidden: ModelIds,
  /** The models in the person's order. A model that is not in it comes after them. */
  order: ModelIds,
});
export type MenuModels = typeof MenuModelsSchema.Type;

/** `saved` with the entry of `change`'s provider replaced, or dropped when it says nothing. */
export function withMenuModels(
  saved: readonly MenuModels[] | undefined,
  change: MenuModels | undefined,
): readonly MenuModels[] | undefined {
  if (change === undefined) return saved;
  const others = (saved ?? []).filter(({ source }) => source !== change.source);
  const says = change.hidden.length + change.order.length > 0;
  const next = says ? [...others, change] : others;
  return next.length === 0 ? undefined : next;
}

/** `models` in the person's order. A model the order does not name keeps its place after them. */
export function inOrder<T>(
  models: readonly T[],
  idOf: (model: T) => string,
  order: readonly string[],
): readonly T[] {
  const place = new Map(order.map((id, at) => [id, at]));
  const placeOf = (model: T) => place.get(idOf(model)) ?? order.length;
  return models.toSorted((one, other) => placeOf(one) - placeOf(other));
}

/** The order of `ids` once `id` has moved one place, or the same order when it cannot move. */
export function moved(ids: readonly string[], id: string, step: -1 | 1): readonly string[] {
  const at = ids.indexOf(id);
  const other = ids[at + step];
  if (at < 0 || other === undefined) return ids;
  return ids.map((one, index) => (index === at ? other : index === at + step ? id : one));
}
