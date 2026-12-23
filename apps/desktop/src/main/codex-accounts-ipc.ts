// IPC handlers for Settings' Codex accounts: add, rename, remove, the account runs use, and a home.
import { realpath } from "node:fs/promises";
import { type BrowserWindow, dialog } from "electron";
import { Schema } from "effect";
import { CHANNELS } from "../shared/bridge.ts";
import {
  type CodexAccountAdded,
  CodexAccountAddSchema,
  CodexAccountColourSchema,
  CodexAccountDetailsSchema,
  CodexAccountIdSchema,
  CodexAccountRefSchema,
  CodexAccountRenameSchema,
} from "../shared/settings.ts";
import type { CodexBinaryChoice } from "../shared/settings-info.ts";
import {
  chooseAccount,
  colourAccount,
  deleteAccountFolder,
  hideAccountDetails,
  makeAccount,
  removeAccount,
  renameAccount,
  roomForAccount,
  showAccountDetails,
  withAccount,
} from "./codex-accounts.ts";
import { defaultHolderOf, signOutFolderOf } from "./codex-sessions.ts";
import type { CodexSignIns } from "./codex-sign-ins.ts";
import { handle } from "./ipc.ts";
import type { SettingsKeeper } from "./settings-store.ts";

/**
 * Serves the account actions. `data` is ApplyCalm's data folder, where account folders go, and
 * Remove ends a sign-in to the account it removes before it deletes the account's home.
 */
export function serveCodexAccounts(
  window: BrowserWindow,
  place: { readonly data: string; readonly codexEnv: Readonly<Record<string, string>> },
  keeper: SettingsKeeper,
  signIns: CodexSignIns,
): void {
  const { data } = place;
  handle(window, CHANNELS.getCodexDefaultHolder, Schema.Undefined, () =>
    defaultHolderOf({ ...place, settings: () => keeper.current() }),
  );
  handle(window, CHANNELS.addCodexAccount, CodexAccountAddSchema, async (request) => {
    roomForAccount(keeper.current());
    const made = await makeAccount(data, request);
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
  handle(window, CHANNELS.showCodexDetails, CodexAccountDetailsSchema, async (request) => {
    if (request.show) return keeper.edit((current) => showAccountDetails(current, request));
    const own = (await signOutFolderOf(place.codexEnv))?.home;
    const homes = { data: await realpath(data), own };
    return keeper.edit((current) => hideAccountDetails(current, request.account, homes));
  });
  handle(window, CHANNELS.removeCodexAccount, CodexAccountIdSchema, (id) =>
    removeAccount(data, keeper, signIns, id),
  );
  handle(window, CHANNELS.chooseCodexAccount, CodexAccountRefSchema, (account) =>
    keeper.edit((current) => chooseAccount(current, account)),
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
