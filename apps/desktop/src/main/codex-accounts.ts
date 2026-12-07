// Codex accounts beside the Codex in the person's own home (ARCHITECTURE §3.4). Each one runs Codex
// with CODEX_HOME set to its home, where Codex keeps that account's sign-in and settings.
import { randomUUID } from "node:crypto";
import { chmod, mkdir, realpath, rm, stat } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import {
  type CodexAccount,
  type CodexAccountAdd,
  MAX_CODEX_ACCOUNTS,
  type Settings,
} from "../shared/settings.ts";
import type { CodexSignIns } from "./codex-sign-ins.ts";
import { isMissing, isNotFolder } from "./file-errors.ts";
import type { SettingsKeeper } from "./settings-store.ts";

/** One folder per account in ApplyCalm's data folder: the home it made, and the provider confirmed. */
const accountFolder = (data: string, id: string) => join(data, "codex-accounts", id);

const madeHome = (data: string, id: string) => join(accountFolder(data, id), "home");

/** The Codex a run or a check starts, and where the provider the person confirmed for it is kept. */
export interface CodexAccountUse {
  /** The account, or null for the person's own Codex. */
  readonly id: string | null;
  /** The account's CODEX_HOME, or undefined for the person's own home. */
  readonly home: string | undefined;
  readonly providerFile: string;
}

const accountsOf = (settings: Settings) => settings.codexAccounts ?? [];

function accountIn(settings: Settings, id: string): CodexAccount {
  const account = accountsOf(settings).find((candidate) => candidate.id === id);
  if (account === undefined) throw new Error(`Codex account ${id} is not in the settings.`);
  return account;
}

/** The person's own Codex, in their own home. */
const ownUse = (data: string): CodexAccountUse => ({
  id: null,
  home: undefined,
  providerFile: join(data, "codex-provider.json"),
});

/** The Codex of the account `id`, or of the person's own home when `id` is null. */
export function accountUse(data: string, settings: Settings, id: string | null): CodexAccountUse {
  if (id === null) return ownUse(data);
  const account = accountIn(settings, id);
  return {
    id,
    home: account.home ?? madeHome(data, id),
    providerFile: join(accountFolder(data, id), "provider.json"),
  };
}

/** The account runs use: the one chosen in Settings, or the person's own when it is gone. */
export function runAccount(data: string, settings: Settings): CodexAccountUse {
  const chosen = settings.codexAccount;
  const known = accountsOf(settings).some((account) => account.id === chosen);
  return chosen === undefined || !known ? ownUse(data) : accountUse(data, settings, chosen);
}

/** Codex's environment for `home`. An account's home wins over a CODEX_HOME the shell set. */
export function envFor(
  env: Readonly<Record<string, string>>,
  home: string | undefined,
): Readonly<Record<string, string>> {
  return home === undefined ? env : { ...env, CODEX_HOME: home };
}

/** Makes `folder` readable by the person alone, as mkdir's mode reaches only a folder it makes. */
async function makePrivate(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  await chmod(folder, 0o700);
}

/** The real path of the folder at `path`, past any link, or undefined when no folder is there. */
async function realFolder(path: string): Promise<string | undefined> {
  try {
    const real = await realpath(path);
    return (await stat(real)).isDirectory() ? real : undefined;
  } catch (error) {
    if (isMissing(error) || isNotFolder(error)) return undefined;
    throw error;
  }
}

const within = (folder: string, path: string) => {
  const rest = relative(folder, path);
  return rest === "" || !(rest === ".." || rest.startsWith(`..${sep}`) || isAbsolute(rest));
};

export type MadeAccount =
  | { readonly kind: "made"; readonly account: CodexAccount }
  | { readonly kind: "noFolder" }
  | { readonly kind: "inData" };

/**
 * Makes an account's folder in ApplyCalm's data folder. With no home named, ApplyCalm makes it one
 * there, readable by the person alone. A named home must be a folder already, used as it is,
 * outside ApplyCalm's data folder, where Remove deletes account folders and Export copies files.
 */
export async function makeAccount(data: string, request: CodexAccountAdd): Promise<MadeAccount> {
  const home = request.home?.trim();
  if (home !== undefined) {
    const real = isAbsolute(home) ? await realFolder(home) : undefined;
    if (real === undefined) return { kind: "noFolder" };
    if (within(await realpath(data), real)) return { kind: "inData" };
  }
  const id = `codex-${randomUUID()}`;
  await makePrivate(accountFolder(data, id));
  if (home === undefined) await makePrivate(madeHome(data, id));
  const account: CodexAccount = {
    id,
    name: request.name.trim(),
    ...(home === undefined ? {} : { home }),
  };
  return { kind: "made", account };
}

/** Refuses another account once Settings holds as many as it keeps. */
export function roomForAccount(settings: Settings): void {
  if (accountsOf(settings).length >= MAX_CODEX_ACCOUNTS)
    throw new Error(`Settings keep at most ${MAX_CODEX_ACCOUNTS} Codex accounts.`);
}

export function withAccount(settings: Settings, account: CodexAccount): Settings {
  roomForAccount(settings);
  return { ...settings, codexAccounts: [...accountsOf(settings), account] };
}

export function renameAccount(settings: Settings, id: string, name: string): Settings {
  accountIn(settings, id);
  const codexAccounts = accountsOf(settings).map((account) =>
    account.id === id ? { ...account, name: name.trim() } : account,
  );
  return { ...settings, codexAccounts };
}

/** The settings with runs on `id`, or on the person's own Codex when `id` is null. */
export function chooseAccount(settings: Settings, id: string | null): Settings {
  const { codexAccount: _left, ...rest } = settings;
  if (id === null) return rest;
  accountIn(settings, id);
  return { ...rest, codexAccount: id };
}

/** Deletes an account's folder, with the home ApplyCalm made and the sign-in Codex kept there. */
export async function deleteAccountFolder(data: string, id: string): Promise<void> {
  await rm(accountFolder(data, id), { recursive: true, force: true });
}

/** The settings without `id`. Runs that used it go back to the person's own Codex. */
export function withoutAccount(settings: Settings, id: string): Settings {
  accountIn(settings, id);
  const kept = settings.codexAccount === id ? chooseAccount(settings, null) : settings;
  return { ...kept, codexAccounts: accountsOf(kept).filter((account) => account.id !== id) };
}

/**
 * Removes the account `id`: its sign-in, its folder and its place in the settings. The settings
 * keep the account until its folder is gone, so a Remove that failed can run again.
 */
export function removeAccount(
  data: string,
  keeper: SettingsKeeper,
  signIns: CodexSignIns,
  id: string,
): Promise<Settings> {
  accountIn(keeper.current(), id);
  return signIns.removing(id, async () => {
    await deleteAccountFolder(data, id);
    return keeper.edit((current) => withoutAccount(current, id));
  });
}
