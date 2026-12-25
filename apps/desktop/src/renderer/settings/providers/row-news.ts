// Which rows a check changed, for the line a screen reader hears.
import type { ProviderRow } from "./provider-rows.ts";
import type { ProviderStatus } from "./provider-words.ts";

type Statuses = ReadonlyMap<string, ProviderStatus>;

export interface RowNews {
  /** What each row's last finished check said, by the row's key. */
  readonly known: Statuses;
  /** The rows whose status the running or last round of checks changed. */
  readonly changed: Statuses;
  readonly running: boolean;
}

export const NO_NEWS: RowNews = { known: new Map(), changed: new Map(), running: false };

const same = (one: Statuses, other: Statuses) =>
  one.size === other.size && [...one].every(([key, status]) => other.get(key) === status);

/** The news after a look at `rows`, or the same news when they say nothing new. */
export function newsAfter(
  news: RowNews,
  rows: readonly (Pick<ProviderRow, "status" | "last"> & { readonly key: string })[],
): RowNews {
  const running = rows.some(({ status, last }) => last !== undefined || status === "checking");
  const known = new Map<string, ProviderStatus>();
  const changed = new Map<string, ProviderStatus>(running && !news.running ? [] : news.changed);
  for (const { key, status, last } of rows) {
    const before = news.known.get(key) ?? last;
    // A row nothing was known of says how it stands for the first time, which is no change.
    if (last === undefined && status !== "checking") {
      known.set(key, status);
      if (before !== undefined && before !== status) changed.set(key, status);
    } else if (before !== undefined) known.set(key, before);
  }
  return running === news.running && same(known, news.known) && same(changed, news.changed)
    ? news
    : { known, changed, running };
}
