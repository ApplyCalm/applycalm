// The row menu's way to another job search or to none, as T3 Code's "Move to another project"
// (T3_FEATURES §2). With no search there is nowhere to move, so the menu stays as it was.
import type { TFunction } from "i18next";
import { Folder, FolderInput, FolderMinus } from "lucide-react";
import type { SavedSearch } from "../../shared/searches.ts";
import type { Command } from "./Commands.tsx";
import { type Changed, putInto } from "./job-saves.ts";
import type { Change } from "./save-failure.ts";

interface MoveAbout {
  readonly t: TFunction;
  readonly job: Changed;
  readonly searches: readonly SavedSearch[] | undefined;
  /** The job search the application is in, or null for none. */
  readonly now: string | null;
  /** Saves a change of the application, and says so when it could not. */
  readonly save: (what: Change, change: () => Promise<unknown>) => void;
}

export function moveItems({ t, job, searches = [], now, save }: MoveAbout): Command[] {
  const to = (search: string | null) => () => save("moved", () => putInto(job, search, now));
  const items: Command[] = searches
    .filter(({ id }) => id !== now)
    .map(({ id, name }) => ({
      id: `into-${id}`,
      label: name,
      icon: Folder,
      keepRow: true,
      run: to(id),
    }));
  if (now !== null)
    items.push({ label: t("searches.none"), icon: FolderMinus, keepRow: true, run: to(null) });
  if (items.length === 0) return [];
  const label = t("searches.move");
  return [{ label, icon: FolderInput, keepRow: true, choices: { label, items } }];
}
