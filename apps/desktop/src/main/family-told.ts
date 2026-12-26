// Tells the page and the phones of the other applications for a job when one of them changes in
// what the others show of it, as when it was sent (forks.ts).
import { familyOf } from "@applycalm/core/fork-hold";
import { type Again, twice } from "./notices.ts";
import type { Workspace } from "./workspace.ts";

export interface FamilyTold {
  /** `application` changed, so each other one of its family hears of it if that shows there. */
  readonly changed: (application: number) => Promise<void>;
}

export function familyTold(
  workspace: Workspace,
  tell: (application: number) => void,
  again: Again,
): FamilyTold {
  const last = new Map<number, string>();
  const look = async (application: number) => {
    const family = await workspace(familyOf(application));
    const [first] = family;
    if (first === undefined) return;
    const shown = JSON.stringify(
      family.map(({ id, name, role, status, cv, sent }) => [id, name, role, status, cv, sent]),
    );
    if (last.get(first.family) === shown) return;
    // Kept only once all are told, so a page that could not be told is told again.
    last.delete(first.family);
    for (const { id } of family) if (id !== application) tell(id);
    last.set(first.family, shown);
  };
  return {
    changed: twice(again, (application, stopped) => look(application).catch(stopped)),
  };
}
