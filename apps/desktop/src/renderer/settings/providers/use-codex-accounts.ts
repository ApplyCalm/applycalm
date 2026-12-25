import { useCallback, useEffect, useRef, useState } from "react";
import { type AccountColour, type AccountLook } from "../../../shared/account-look.ts";
import {
  type CodexAccount,
  type CodexAccountAdd,
  type CodexAccountAdded,
  type Settings,
  showsDetails,
} from "../../../shared/settings.ts";
import type { SettingsState } from "../../use-settings.ts";
import type { AddOutcome } from "./AddAccountDialog.tsx";
import type { AccountsView } from "./ProvidersSection.tsx";
import type { CodexView } from "./provider-status.ts";
import type { useSignOut } from "./use-sign-out.ts";

/** Codex's check in `account`'s home, or in the person's own home when null. */
export async function readCodex(account: string | null): Promise<CodexView> {
  try {
    return await window.applycalm.getCodexOverview(account);
  } catch {
    return "failed";
  }
}

/**
 * `view` without an email and plan the person no longer shows, by `look` as saved. They leave this
 * page's memory with the yes, on each account it was taken back for, so showing them again asks anew.
 */
export function withoutHidden(view: CodexView, look: AccountLook | undefined): CodexView {
  if (typeof view === "string" || view.details === undefined || look?.showDetails === true)
    return view;
  const { details: _hidden, ...kept } = view;
  return kept;
}

/** The same check for the agent's picker, which shows no email and no plan. */
export const readCatalog = async (account: string | null): Promise<CodexView> =>
  withoutHidden(await readCodex(account), undefined);

/**
 * The account ApplyCalm made whose folder holds the default Codex folder, or null. Undefined when
 * the main process could not say, so Remove waits instead of promising too much.
 */
async function readHolder(): Promise<string | null | undefined> {
  try {
    return await window.applycalm.getCodexDefaultHolder();
  } catch {
    // The same folders fail the Codex checks, and the page says so where those show.
    return undefined;
  }
}

type Views = Readonly<Record<string, CodexView>>;

/** The last check of each account on `list`, less the email and plan of one the person hides. */
function withoutHiddenOnes(views: Views, list: readonly CodexAccount[]): Views {
  const changed = list.flatMap((look) => {
    const view = views[look.id];
    const kept = view === undefined ? view : withoutHidden(view, look);
    return kept === undefined || kept === view ? [] : [[look.id, kept] as const];
  });
  return changed.length === 0 ? views : { ...views, ...Object.fromEntries(changed) };
}

/**
 * Each account's check, read when the page opens and when an account is added. The main process
 * checks one Codex at a time. A sign-in can update a shared folder while a check is running.
 */
export function useAccountViews(list: readonly CodexAccount[]) {
  const [views, setViews] = useState<Views>({});
  const kept = withoutHiddenOnes(views, list);
  if (kept !== views) setViews(kept);
  // Add and Remove change which account holds the default folder, and both change the list.
  const [holder, setHolder] = useState<string | null>();
  // Each account's newest read. A read that answers after a newer one started is dropped.
  const pending = useRef(new Map<string, symbol>());
  const readEach = useCallback((each: readonly string[]) => {
    const readOne = async (id: string) => {
      const mine = Symbol(id);
      pending.current.set(id, mine);
      const view = await readCodex(id);
      if (pending.current.get(id) !== mine) return;
      pending.current.delete(id);
      setViews((current) => ({ ...current, [id]: view }));
    };
    for (const id of each) void readOne(id);
  }, []);
  const readAll = useCallback(
    (each: readonly string[]) => {
      const reads = new Map<string, symbol>();
      pending.current = reads;
      readEach(each);
      const readHeld = async () => {
        const id = await readHolder();
        if (pending.current === reads) setHolder(id);
      };
      void readHeld();
    },
    [readEach],
  );
  // The ids as one string, so the check runs again only when the list of accounts changes.
  const listed = list.map(({ id }) => id).join("\n");
  useEffect(() => {
    const each = listed === "" ? [] : listed.split("\n");
    readAll(each);
    return () => {
      pending.current.clear();
    };
  }, [listed, readAll]);
  const checkAll = useCallback(() => {
    const each = listed === "" ? [] : listed.split("\n");
    setViews(Object.fromEntries(each.map((id) => [id, "loading"])));
    readAll(each);
  }, [listed, readAll]);
  const show = useCallback((id: string, view: CodexView) => {
    pending.current.delete(id);
    setViews((current) => ({ ...current, [id]: view }));
  }, []);
  /** Reads `each` again. The other accounts' reads under way still show when they answer. */
  const recheck = useCallback(
    (each: readonly string[]) => {
      if (each.length === 0) return;
      setViews((current) => ({
        ...current,
        ...Object.fromEntries(each.map((id) => [id, "loading"])),
      }));
      readEach(each);
    },
    [readEach],
  );
  return { known: { views, holder }, checkAll, show, recheck, reread: readEach };
}

/**
 * The colour of an account, and whether its email and plan show. After the second, `reread` checks
 * the account again and the page keeps its last check meanwhile, so nothing on it moves.
 */
export function useAccountLook(
  saveWith: SettingsState["saveWith"],
  reread: { readonly own: () => void; readonly each: (accounts: readonly string[]) => void },
) {
  const { own, each } = reread;
  const onColour = useCallback(
    (account: string | null, colour: AccountColour | null) =>
      void saveWith(() => window.applycalm.colourCodexAccount({ account, colour })),
    [saveWith],
  );
  const onShowDetails = useCallback(
    (account: string | null, show: boolean) => {
      const change = async () => {
        const kept = await saveWith(() => window.applycalm.showCodexDetails({ account, show }));
        if (!kept) return;
        if (account === null) own();
        else each([account]);
      };
      void change();
    },
    [saveWith, own, each],
  );
  return { onColour, onShowDetails };
}

/** What Settings keeps of the Codex accounts, with each one's check. */
export const accountsOf = (
  { codexAccount, ownCodex }: Settings,
  known: Pick<AccountsView, "list" | "views" | "holder">,
): AccountsView => ({
  inUse: codexAccount ?? null,
  own: ownCodex,
  ...known,
});

interface SignInActions {
  readonly onSignIn: (account: string | null) => void;
  readonly onSignInKey: (account: string | null, apiKey: string) => void;
  readonly onSignOut: ReturnType<typeof useSignOut>["onSignOut"];
}

/**
 * The same actions, each of which takes back the yes to an account's email and plan. The next
 * sign-in there may be another person's, so Settings asks again. A sign-in does not start while an
 * old yes stands. A sign-out does, as the person wants to be out whatever the disk says. The main
 * process takes the yes back too, and this shows the page the settings without it.
 */
export function askAgainAfter(
  { settings, saveWith }: Pick<SettingsState, "settings" | "saveWith">,
  { onSignIn, onSignInKey, onSignOut }: SignInActions,
): SignInActions {
  // The main process knows which accounts share the sign-in, so a yes on any page counts here.
  const pages = [null, ...(settings.codexAccounts ?? []).map(({ id }) => id)];
  const stands = pages.some((page) => showsDetails(settings, page));
  const forget = async (account: string | null, then: (forgotten: boolean) => void) => {
    const forgotten = saveWith(() => window.applycalm.showCodexDetails({ account, show: false }));
    // With no yes on this page the press acts at once. One still being saved is taken back too.
    if (!stands) then(true);
    const kept = await forgotten;
    if (stands) then(kept);
  };
  return {
    onSignIn: (account) => void forget(account, (forgotten) => forgotten && onSignIn(account)),
    onSignInKey: (account, apiKey) =>
      void forget(account, (forgotten) => forgotten && onSignInKey(account, apiKey)),
    onSignOut: (account, sharing, defaultId) =>
      void forget(account, () => onSignOut(account, sharing, defaultId)),
  };
}

async function onBrowseHome() {
  const picked = await window.applycalm.chooseCodexHome();
  return picked.kind === "chosen" ? picked.path : undefined;
}

/**
 * Add, rename, remove and the account runs use, each saved by the main process. `signIn` starts
 * OpenAI's sign-in in an account's home.
 */
export function useAccountActions(
  state: SettingsState,
  signIn: (account: string) => void,
  checkDefault: () => void,
) {
  const { saveWith } = state;
  const onAddAccount = useCallback(
    async (request: CodexAccountAdd): Promise<AddOutcome> => {
      // In turn with the other changes, so the answer cannot bring back an account removed since.
      const answer: { added?: CodexAccountAdded; failure?: unknown } = {};
      const kept = await saveWith(async () => {
        try {
          answer.added = await window.applycalm.addCodexAccount(request);
        } catch (error: unknown) {
          // The form says no account was added, so the page does not say that the save failed.
          answer.failure = error;
          return undefined;
        }
        return answer.added.kind === "added" ? answer.added.settings : undefined;
      });
      const { added, failure } = answer;
      if (!kept || added === undefined)
        throw new Error("The Codex account was not added.", { cause: failure });
      if (added.kind !== "added") return added.kind;
      location.hash = `settings/codex/${added.id}`;
      // A home ApplyCalm made has no sign-in yet. A home the person named has its own.
      if (request.home === undefined) signIn(added.id);
      else checkDefault();
      return { added: added.id };
    },
    [saveWith, signIn, checkDefault],
  );
  const onRename = useCallback(
    (id: string, name: string) =>
      void saveWith(() => window.applycalm.renameCodexAccount({ id, name })),
    [saveWith],
  );
  const onUse = useCallback(
    (account: string | null) => void saveWith(() => window.applycalm.chooseCodexAccount(account)),
    [saveWith],
  );
  const onRemove = useRemoveAccount(saveWith, checkDefault);
  return { onAddAccount, onRename, onUse, onRemove, onBrowseHome };
}

function useRemoveAccount(saveWith: SettingsState["saveWith"], checkDefault: () => void) {
  // A second Remove while the first still runs would ask the main process twice.
  const removing = useRef(new Set<string>());
  return useCallback(
    (id: string, busy: () => void, held: boolean) => {
      if (removing.current.has(id)) return;
      removing.current.add(id);
      const remove = async () => {
        try {
          let inUse = false;
          const removed = await saveWith(async () => {
            const result = await window.applycalm.removeCodexAccount(id);
            if (result !== "busy") return result;
            inUse = true;
            return undefined;
          });
          if (inUse) return busy();
          // The default folder went with the account's, and its last check still shows a sign-in.
          if (removed && held) checkDefault();
          // The account's page is gone, so the page shows the person's own Codex.
          if (removed && location.hash === `#settings/codex/${id}`)
            location.hash = "settings/codex";
        } finally {
          removing.current.delete(id);
        }
      };
      void remove();
    },
    [saveWith, checkDefault],
  );
}
