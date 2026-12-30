// IPC handlers for Settings' Codex accounts: add, rename, remove, the account runs use, and a home.
import { type BrowserWindow, dialog } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import {
  type CodexAccountAdded,
  CodexAccountAddSchema,
  CodexAccountColourSchema,
  CodexAccountDetailsSchema,
  CodexAccountRefSchema,
  type CodexAccountRemove,
  CodexAccountRemoveSchema,
  CodexAccountRenameSchema,
} from "../shared/settings.ts";
import type { CodexBinaryChoice } from "../shared/settings-info.ts";
import {
  chooseAccount,
  colourAccount,
  deleteAccountFolder,
  makeAccount,
  removeAccount,
  renameAccount,
  roomForAccount,
  showAccountDetails,
  withAccount,
} from "./codex-accounts.ts";
import { defaultHolderOf, forgetDetails } from "./codex-sessions.ts";
import type { CodexSignIns } from "./codex-sign-ins.ts";
import { handle } from "./ipc.ts";
import type { KnownStore } from "./known-providers.ts";
import type { OwnTools } from "./own-tools.ts";
import type { SearchRoots } from "./provider-find.ts";
import type { SettingsKeeper } from "./settings-store.ts";
import type { ToolSecrets } from "./tool-secrets.ts";
import { keepingFollowers } from "./default-agent.ts";
import type { Workspace } from "./workspace.ts";

interface AccountsPlace {
  readonly data: string;
  readonly tools: Pick<OwnTools, "placed" | "saving">;
  readonly known: Pick<KnownStore, "accountGone">;
  readonly secrets: ToolSecrets;
  readonly workspace: Workspace;
  readonly searchRoots: Pick<SearchRoots, "home">;
}

/**
 * Removes an account, with what the last check said of it. A press can wait behind a change of the
 * default folder, so what goes is compared with what the person read before anything does.
 */
async function accountRemoved(
  place: AccountsPlace,
  keeper: SettingsKeeper,
  signIns: CodexSignIns,
  { id, holdsDefault }: CodexAccountRemove,
) {
  const { data, known, secrets, tools } = place;
  const takesDefault = async () =>
    (await defaultHolderOf({ ...place, settings: () => keeper.current() })) === id;
  const removed = await removeAccount(data, keeper, signIns, {
    id,
    erasing: (erase) =>
      tools.saving.inTurn(async () =>
        !holdsDefault && (await takesDefault()) ? "changed" : erase(),
      ),
  });
  if (removed === "busy" || removed === "changed") return removed;
  known.accountGone(id);
  // A save for the account that began before this one has ended by its turn, and kept no value.
  await tools.saving.inTurn(() => secrets.drop(id));
  return removed;
}

/**
 * Serves the account actions. `data` is ApplyCalm's data folder, where account folders go, and
 * Remove ends a sign-in to the account it removes before it deletes the account's home.
 */
export function serveCodexAccounts(
  window: BrowserWindow,
  place: AccountsPlace,
  keeper: SettingsKeeper,
  signIns: CodexSignIns,
): void {
  const { data } = place;
  handle(window, CHANNELS.getCodexDefaultHolder, Schema.Undefined, () =>
    defaultHolderOf({ ...place, settings: () => keeper.current() }),
  );
  handle(window, CHANNELS.addCodexAccount, CodexAccountAddSchema, async (request) => {
    roomForAccount(keeper.current());
    const made = await makeAccount(data, request, place.searchRoots.home);
    if (made.kind !== "made") return made satisfies CodexAccountAdded;
    const { account } = made;
    try {
      const settings = await keeper.edit((current) => withAccount(current, account));
      return { kind: "added", id: account.id, settings } satisfies CodexAccountAdded;
    } catch (error) {
      // Settings that do not list the account leave its folder to no one, so it goes too.
      await deleteAccountFolder(data, account.id);
      throw error;
    }
  });
  handle(window, CHANNELS.renameCodexAccount, CodexAccountRenameSchema, ({ id, name }) =>
    keeper.edit((current) => renameAccount(current, id, name)),
  );
  handle(window, CHANNELS.colourCodexAccount, CodexAccountColourSchema, (request) =>
    keeper.edit((current) => colourAccount(current, request)),
  );
  handle(window, CHANNELS.showCodexDetails, CodexAccountDetailsSchema, (request) => {
    if (!request.show)
      return forgetDetails({ ...place, editSettings: keeper.edit }, request.account);
    return keeper.edit((current) => {
      // The yes would go to whoever signs in, whom the person has not seen. The page offers none.
      if (signIns.underWay()) throw new Error("Codex is signing in or out.");
      return showAccountDetails(current, request);
    });
  });
  handle(window, CHANNELS.removeCodexAccount, CodexAccountRemoveSchema, (request) =>
    accountRemoved(place, keeper, signIns, request),
  );
  handle(window, CHANNELS.chooseCodexAccount, CodexAccountRefSchema, (account) =>
    keeper.edit(keepingFollowers(place.workspace, (current) => chooseAccount(current, account))),
  );
  // Codex's home is a hidden folder, such as ~/.codex, so the picker shows hidden folders.
  handle(
    window,
    CHANNELS.chooseCodexHome,
    Schema.Undefined,
    async (): Promise<CodexBinaryChoice> => {
      const picked = await dialog.showOpenDialog(window, {
        properties: ["openDirectory", "showHiddenFiles"],
      });
      const chosen = picked.filePaths[0];
      return picked.canceled || chosen === undefined
        ? { kind: "cancelled" }
        : { kind: "chosen", path: chosen };
    },
  );
}
