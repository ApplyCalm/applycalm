// Which of a provider's models the agent menu lists and in what order, as T3 Code keeps them. A
// provider the person changed nothing of has no entry, and its models stay as the provider lists them.
import { cliProviders } from "@applycalm/harness-bridge/cli/provider";
import { Schema } from "effect";

const MenuSource = Schema.Literals(["codex", "pi", "openCode", ...cliProviders]);
/** A provider of the agent menu. Codex's entry covers all its accounts. */
export type MenuSource = typeof MenuSource.Type;

/** The most models one list of Settings holds. */
const MODELS_MAX = 5000;

const ModelIds = Schema.Array(
  Schema.String.check(Schema.isMaxLength(200), Schema.isPattern(/^[^\0\r\n]+$/)),
).check(Schema.isMaxLength(MODELS_MAX));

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

/** `ids` as long as Settings holds. The first that the provider does not list now go for the rest. */
function fitting(ids: readonly string[], listed: readonly string[]): readonly string[] {
  let over = ids.length - MODELS_MAX;
  if (over <= 0) return ids;
  const now = new Set(listed);
  return ids.filter((id) => now.has(id) || --over < 0).slice(0, MODELS_MAX);
}

/** `entry` with `id` one place on among the `listed` models, and the others where they are. */
export function withMove(
  entry: MenuModels,
  listed: readonly string[],
  { id, step }: { readonly id: string; readonly step: -1 | 1 },
): MenuModels {
  const now = inOrder(listed, (one) => one, entry.order);
  const next = moved(now, id, step);
  if (next === now) return entry;
  // A model the provider does not list now keeps its place for when it comes back.
  const rest = [...next];
  const order = entry.order.flatMap((one) => (listed.includes(one) ? rest.splice(0, 1) : [one]));
  return { ...entry, order: fitting([...order, ...rest], listed) };
}

const none = (): boolean => false;

/**
 * Which of the `listed` models the menu leaves out, in the person's order. One that `stays` never
 * is, and neither is the first when the person hid all that are listed, or the menu had none.
 */
export function hiddenOf(
  listed: readonly string[],
  { hidden, order }: MenuModels,
  stays: (id: string) => boolean = none,
): readonly string[] {
  const out = inOrder(listed, (id) => id, order).filter((id) => hidden.includes(id) && !stays(id));
  return out.length < listed.length ? out : out.slice(1);
}

/** `entry` with one of the `listed` models shown or hidden. The last one shown is never hidden. */
export function withModel(
  entry: MenuModels,
  listed: readonly string[],
  { id, shown }: { readonly id: string; readonly shown: boolean },
  stays: (id: string) => boolean = none,
): MenuModels {
  const out = hiddenOf(listed, entry, stays);
  if (!shown && (out.includes(id) || out.length + 1 === listed.length)) return entry;
  const kept = entry.hidden.filter(
    (one) => one !== id && (!listed.includes(one) || out.includes(one) || stays(one)),
  );
  return { ...entry, hidden: fitting(shown ? kept : [...kept, id], listed) };
}
