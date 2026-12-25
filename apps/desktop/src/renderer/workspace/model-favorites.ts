import { Option, Schema } from "effect";
import { useCallback, useState } from "react";
import { SetupIdSchema } from "../../shared/providers.ts";
import { CliProviderSchema, CodexAccountIdSchema, SafeSingleLine } from "../../shared/settings.ts";

const KEY = "applycalm.model.favorites";
const Favorite = Schema.Struct({
  source: Schema.Union([
    CodexAccountIdSchema,
    SetupIdSchema,
    Schema.Literals(["codex", "pi", "openCode"]),
    CliProviderSchema,
  ]),
  model: SafeSingleLine(200).check(Schema.isPattern(/\S/)),
});
export type FavoriteModel = typeof Favorite.Type;
const decode = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(Favorite)));

interface Saved {
  readonly entries: readonly FavoriteModel[];
  readonly error: boolean;
  readonly unreadable?: boolean;
}

export function parseFavorites(raw: string | null) {
  return raw === null ? [] : Option.getOrUndefined(decode(raw));
}

function stored(): Saved {
  try {
    const entries = parseFavorites(localStorage.getItem(KEY));
    if (entries) return { entries, error: false };
  } catch {
    return { entries: [], error: true, unreadable: true };
  }
  return { entries: [], error: true, unreadable: true };
}

export function useFavorites() {
  const [{ entries, error, unreadable }, set] = useState(stored);
  const has = (model: FavoriteModel) =>
    entries.some((entry) => entry.source === model.source && entry.model === model.model);
  const save = (next: readonly FavoriteModel[]) => {
    if (unreadable) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
      set({ entries: next, error: false });
    } catch {
      set({ entries, error: true });
    }
  };
  const toggle = (model: FavoriteModel) =>
    save(
      has(model)
        ? entries.filter((entry) => entry.source !== model.source || entry.model !== model.model)
        : [...entries, model],
    );
  const retry = useCallback(() => set(stored()), []);
  return { entries, error, unreadable, has, toggle, save, retry };
}
