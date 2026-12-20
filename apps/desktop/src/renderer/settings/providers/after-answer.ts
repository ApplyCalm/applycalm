// Which checks follow an answer about one Codex account, so each row that shares its folder or its
// Codex shows the answer too.
import type { CodexAccount } from "../../../shared/settings.ts";
import type { CodexView } from "./provider-status.ts";

export interface FollowUp {
  /** Read again where Settings finds each program. */
  readonly providers: boolean;
  /** Check the default Codex again. */
  readonly codex: boolean;
  /** Check every account again. */
  readonly all: boolean;
  /** Check these accounts again, when not every one. */
  readonly accounts: readonly string[];
}

const NONE: FollowUp = { providers: false, codex: false, all: false, accounts: [] };

/**
 * What to check again after `view` answered for `account`, the default Codex when null. `holder`
 * is the account ApplyCalm made whose folder holds the default one: null for none, undefined while
 * Settings can't say.
 */
export function followUp(
  account: string | null,
  view: CodexView,
  list: readonly CodexAccount[],
  holder: string | null | undefined,
): FollowUp {
  const others = list.flatMap((item) => (item.id === account ? [] : [item.id]));
  // Every account runs the same Codex, so a Codex that went is gone for each of them, and from
  // where Settings last found it.
  if (typeof view !== "string" && view.state === "missing")
    return { ...NONE, providers: true, codex: account !== null, accounts: others };
  // A named home can also be the person's default, whose path the page never sees.
  const unconfirmed =
    view === "failed" || view === "loading" || (view.state === "error" && !view.signedIn);
  if (account === null) {
    // So can the home of an account ApplyCalm made, whose folder then holds the default one.
    if (holder === null && !list.some((item) => item.home !== undefined)) return NONE;
    return { ...NONE, codex: unconfirmed, all: true };
  }
  const home = list.find((item) => item.id === account)?.home;
  // Until Settings can say which made account holds the default folder, any one may.
  if (home === undefined && holder !== undefined && holder !== account) return NONE;
  // Codex may have saved the key before the check failed. Read each account afresh.
  if (unconfirmed) return { ...NONE, codex: true, all: true };
  // Each account that shares the Codex folder has a folder of its own here, so it checks again. A
  // made account shares the default's login only when its home is the default folder.
  const aliases = typeof view === "string" ? [] : (view.defaultAliases ?? []);
  const sharing = list.filter((item) =>
    home === undefined
      ? aliases.includes(account) && aliases.includes(item.id)
      : item.home === home,
  );
  return {
    ...NONE,
    codex: true,
    accounts: sharing.flatMap((item) => (item.id === account ? [] : [item.id])),
  };
}
