import { Option, Schema } from "effect";
import { useCallback, useEffect, useState } from "react";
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

const isOther = (one: FavoriteModel) => (entry: FavoriteModel) =>
  entry.source !== one.source || entry.model !== one.model;

export const withoutFavorite = (entries: readonly FavoriteModel[], model: FavoriteModel) =>
  entries.filter(isOther(model));

/** Saves what `made` gives of the list as it is by now, which stays when it cannot be saved. */
export function saveFavorites(
  made: (now: readonly FavoriteModel[]) => readonly FavoriteModel[],
): Saved {
  const now = stored();
  if (now.unreadable) return now;
  const entries = made(now.entries);
  try {
    localStorage.setItem(KEY, JSON.stringify(entries));
    return { entries, error: false };
  } catch {
    return { entries: now.entries, error: true };
  }
}

// Settings opens over a page with a picker, and each shows what the other saves.
const hearers = new Set<(saved: Saved) => void>();

export function useFavorites() {
  const [{ entries, error, unreadable }, set] = useState(stored);
  useEffect(() => {
    hearers.add(set);
    return () => void hearers.delete(set);
  }, []);
  const has = (model: FavoriteModel) => !entries.every(isOther(model));
  /** Changes the list as it is saved by then, so that two changes at once both count. */
  const change = (made: Parameters<typeof saveFavorites>[0]) => {
    if (unreadable) return;
    const saved = saveFavorites(made);
    if (saved.error) return set(saved);
    for (const hear of hearers) hear(saved);
  };
  const toggle = (model: FavoriteModel) => {
    const starred = has(model);
    change((now) => [...withoutFavorite(now, model), ...(starred ? [] : [model])]);
  };
  const retry = useCallback(() => set(stored()), []);
  return { entries, error, unreadable, has, toggle, change, retry };
}
