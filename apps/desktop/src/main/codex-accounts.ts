// Codex accounts beside the Codex in the person's own home (ARCHITECTURE §3.4). Each one runs Codex
// with CODEX_HOME set to its home, where Codex keeps that account's sign-in and settings.
import { randomUUID } from "node:crypto";
import { access, chmod, constants, lstat, mkdir, realpath, rm, stat } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { Data } from "effect";
import { type AccountLook } from "../shared/account-look.ts";
import { MAX_SETUPS } from "../shared/setups.ts";
import { withoutSetup } from "../shared/model-levels.ts";
import { expanded, PLACE_MAX } from "../shared/tool-setup.ts";
import {
  type CodexAccount,
  type CodexAccountAdd,
  type CodexAccountColour,
  type CodexAccountDetails,
  type Settings,
  showsDetails,
} from "../shared/settings.ts";
import type { CodexSignIns } from "./codex-sign-ins.ts";
import { isLoop, isMissing, isNotFolder, isRefused, isTooLongPath } from "./file-errors.ts";
import { oneAtATime, type OneAtATime } from "./one-at-a-time.ts";
import type { SettingsKeeper } from "./settings-store.ts";
import { takesFiles } from "./takes-files.ts";

const accountsFolder = (data: string) => join(data, "codex-accounts");

/** One folder per account in ApplyCalm's data folder: the home it made, and the provider confirmed. */
const accountFolder = (data: string, id: string) => join(accountsFolder(data), id);

const madeHome = (data: string, id: string) => join(accountFolder(data, id), "home");

const defaultProvider = (data: string) => join(data, "codex-provider.json");
const accountProvider = (data: string, id: string) =>
  join(accountFolder(data, id), "provider.json");

// A job, CV import and Remove can all reach the same confirmation through different stores.
const pending = new Map<string, OneAtATime>();
export async function inProviderOrder<T>(file: string, step: () => Promise<T>): Promise<T> {
  const key = basename(file) === "provider.json" ? basename(dirname(file)) : file;
  const queue = pending.get(key) ?? oneAtATime();
  pending.set(key, queue);
  const result = queue.inTurn(step);
  const last = queue.idle();
  try {
    return await result;
  } finally {
    if (queue.idle() === last) pending.delete(key);
  }
}

/** Checks the folders between the data folder and a provider's file: real folders, not links. */
export async function checkProviderFolder({ root, path }: { root: string; path: string }) {
  const folder = dirname(path);
  if (folder !== root) {
    for (const parent of [dirname(folder), folder]) {
      if (!(await lstat(parent)).isDirectory() || (await realpath(parent)) !== parent)
        throw new CodexHomeChanged({ home: folder });
    }
  }
}

// Resolve only the data folder. The store checks every directory below it for links.
export async function providerLocation(file: string) {
  const folder = dirname(file);
  if (file === defaultProvider(folder)) {
    const root = await realpath(folder);
    return { root, path: defaultProvider(root) };
  }
  const data = dirname(dirname(folder));
  const id = basename(folder);
  if (file !== accountProvider(data, id)) throw new Error("Unknown provider file.");
  const root = await realpath(data);
  return { root, path: accountProvider(root, id) };
}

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
  providerFile: defaultProvider(data),
});

/** The Codex of the account `id`, or of the person's own home when `id` is null. */
export function accountUse(data: string, settings: Settings, id: string | null): CodexAccountUse {
  if (id === null) return ownUse(data);
  const account = accountIn(settings, id);
  return {
    id,
    home: account.home ?? madeHome(data, id),
    providerFile: accountProvider(data, id),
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

/** Codex's environment in the home of the account `id`, or undefined when that home no longer holds. */
export async function accountEnv(
  data: string,
  settings: Settings,
  id: string | null,
  env: Readonly<Record<string, string>>,
): Promise<Readonly<Record<string, string>> | undefined> {
  if (id === null) return env;
  // A Settings check can outlive the account it started with.
  if (!accountsOf(settings).some((account) => account.id === id)) return undefined;
  const root = await realpath(data);
  const { home } = accountUse(root, settings, id);
  return (await homeHolds(root, settings, home)) ? envFor(env, home) : undefined;
}

/** Makes `folder` readable by the person alone, as mkdir's mode reaches only a folder it makes. */
async function makePrivate(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true, mode: 0o700 });
  await chmod(folder, 0o700);
}

type HomeProblem = "noFolder" | "noAccess" | "inData" | "shared" | "tooLong";

interface Folder {
  readonly real: string;
  readonly mode: number;
  readonly uid: number;
}

/** No system takes a folder's name longer than this, so a path with one leads to no folder. */
const NAME_MAX = 255;

/** The folder at `path`, by its real path past any link, or what keeps it from being one. */
async function realFolder(path: string): Promise<Folder | { readonly problem: HomeProblem }> {
  try {
    const real = await realpath(path);
    const stats = await stat(real);
    if (!stats.isDirectory()) return { problem: "noFolder" };
    // Codex reads and writes in its home, so a folder the person cannot use is no home.
    await access(real, constants.R_OK | constants.W_OK | constants.X_OK);
    return { real, mode: stats.mode, uid: stats.uid };
  } catch (error) {
    if (isMissing(error) || isNotFolder(error) || isLoop(error)) return { problem: "noFolder" };
    if (isTooLongPath(error)) {
      const isName = path.split(/[\\/]/).some((name) => Buffer.byteLength(name) > NAME_MAX);
      return { problem: isName ? "noFolder" : "tooLong" };
    }
    if (isRefused(error)) return { problem: "noAccess" };
    throw error;
  }
}

export const within = (folder: string, path: string) => {
  const rest = relative(folder, path);
  return rest === "" || !(rest === ".." || rest.startsWith(`..${sep}`) || isAbsolute(rest));
};

/** Who runs ApplyCalm. Windows gives no owner or mode here, so `personal` passes its folders. */
export interface Person {
  readonly platform: NodeJS.Platform;
  readonly uid: number;
}

const personNow = (): Person => ({
  platform: process.platform,
  uid: process.getuid?.() ?? -1,
});

/** Whether a folder is the person's alone: theirs, and no one else may write in it. */
export function personal(
  folder: { readonly mode: number; readonly uid: number },
  person: Person,
): boolean {
  if (person.platform === "win32") return true;
  // ApplyCalm cannot tell who else is in a folder's group, so one its group may write in is shared.
  return folder.uid === person.uid && (folder.mode & 0o022) === 0;
}

type NamedHome = { readonly real: string } | { readonly problem: HomeProblem };

/** The real path of the folder `path` names as a home, or what keeps it from being one. */
async function namedFolder(data: string, path: string): Promise<NamedHome> {
  if (!isAbsolute(path)) return { problem: "noFolder" };
  const found = await realFolder(path);
  if ("problem" in found) return found;
  // Settings keep no longer one.
  if (found.real.length > PLACE_MAX) return { problem: "tooLong" };
  if (within(await realpath(data), found.real)) return { problem: "inData" };
  if (!personal(found, personNow())) return { problem: "shared" };
  return { real: found.real };
}

/** As `namedFolder`, once the home also takes a file. */
async function namedHome(data: string, path: string): Promise<NamedHome> {
  const found = await namedFolder(data, path);
  // `access` checks no Windows folder rules (ACLs), so the home must also take a file. Only a
  // folder past the checks above gets one.
  if ("problem" in found || (await takesFiles(found.real))) return found;
  return { problem: "noAccess" };
}

/** Codex cannot start in a folder that no longer belongs to the selected account. */
export class CodexHomeChanged extends Data.TaggedError("CodexHomeChanged")<{
  readonly home: string;
}> {}

/** The folder ApplyCalm keeps for a named account changed, though the person's own may hold. */
export class AccountFolderChanged extends Error {}

/** The person removed the account that was picked, and nobody else was named in its place. */
export class AccountRemoved extends Error {}

/** Whether the account's Codex home is outside the folder ApplyCalm keeps for it: one named. */
export const homeOutside = (use: Pick<CodexAccountUse, "home" | "providerFile">) =>
  use.home !== undefined && !within(dirname(use.providerFile), use.home);

/** Whether runs can still read a named account's provider in the folder ApplyCalm keeps for it. */
export async function ownFolderHolds(data: string, settings: Settings, id: string | null) {
  const account = accountsOf(settings).find((item) => item.id === id);
  // A made account keeps its home in this folder, so the home's own check reads it.
  if (account?.home === undefined) return true;
  try {
    const target = await providerLocation(accountProvider(data, account.id));
    await checkProviderFolder(target);
    await access(dirname(target.path), constants.X_OK);
    return true;
  } catch (error) {
    // A run that finds the folder gone keeps no confirmation and asks again.
    if (isMissing(error)) return true;
    if (error instanceof CodexHomeChanged || isNotFolder(error) || isRefused(error)) return false;
    if (isLoop(error)) return false;
    throw error;
  }
}

/** Whether Codex may still start in this home. Only the data folder itself may be a link. */
export async function homeHolds(
  data: string,
  settings: Settings,
  home: string | undefined,
): Promise<boolean> {
  if (home === undefined) return true;
  // Whether ApplyCalm made a home comes from its account, not from where the path points.
  const named = accountsOf(settings).some((account) => account.home === home);
  if (!named && within(accountsFolder(data), home)) {
    const found = await realFolder(home);
    if ("problem" in found || !personal(found, personNow())) return false;
    return found.real === join(await realpath(data), relative(data, home));
  }
  const found = await namedFolder(data, home);
  return "real" in found && found.real === home;
}

export type MadeAccount =
  | { readonly kind: "made"; readonly account: CodexAccount }
  | { readonly kind: HomeProblem };

// Recursive removal follows links above the account folder. Add and Remove must use our own parent.
async function accountRoot(data: string): Promise<string> {
  const root = await realpath(data);
  const parent = accountsFolder(root);
  try {
    if (!(await lstat(parent)).isDirectory()) throw new Error("The Codex accounts folder changed.");
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  return root;
}

/**
 * Makes an account's folder in ApplyCalm's data folder. With no home named, ApplyCalm makes it one
 * there, readable by the person alone. A named home must be a folder already, used as it is,
 * outside ApplyCalm's data folder, where Remove deletes account folders and Export copies files,
 * and the person's alone, as Codex keeps the account's sign-in there. It is kept by its real path,
 * and a `~` at its start is `home`, the person's own folder.
 */
export async function makeAccount(
  data: string,
  request: CodexAccountAdd,
  home: string,
): Promise<MadeAccount> {
  const typed = request.home?.trim();
  const named = typed === undefined ? undefined : await namedHome(data, expanded(typed, home));
  if (named !== undefined && "problem" in named) return { kind: named.problem };
  const id = `codex-${randomUUID()}`;
  const root = await accountRoot(data);
  const folder = accountFolder(root, id);
  try {
    await makePrivate(folder);
    if (named === undefined) await makePrivate(madeHome(root, id));
  } catch (error) {
    // Nobody hears of the id, so no list would name the folder. A named home stands elsewhere.
    await rm(folder, { recursive: true, force: true });
    throw error;
  }
  const account: CodexAccount = {
    id,
    name: request.name.trim(),
    ...(named === undefined ? {} : { home: named.real }),
  };
  return { kind: "made", account };
}

/** Refuses another account once Settings holds as many as it keeps. */
export function roomForAccount(settings: Settings): void {
  if (accountsOf(settings).length >= MAX_SETUPS)
    throw new Error(`Settings keep at most ${MAX_SETUPS} Codex accounts.`);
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

/** The settings with the look of `id`, or of the person's own Codex when null, as `change` makes it. */
function changeLook(
  settings: Settings,
  id: string | null,
  change: (look: AccountLook) => AccountLook,
): Settings {
  if (id !== null) {
    accountIn(settings, id);
    const codexAccounts = accountsOf(settings).map((account) => {
      if (account.id !== id) return account;
      const { colour: _colour, showDetails: _shown, ...rest } = account;
      return { ...rest, ...change(account) };
    });
    return { ...settings, codexAccounts };
  }
  const { ownCodex = {}, ...rest } = settings;
  const look = change(ownCodex);
  return Object.keys(look).length === 0 ? rest : { ...rest, ownCodex: look };
}

export const colourAccount = (settings: Settings, { account, colour }: CodexAccountColour) =>
  changeLook(settings, account, ({ showDetails }) => ({
    ...(showDetails === undefined ? {} : { showDetails }),
    ...(colour === null ? {} : { colour }),
  }));

export const showAccountDetails = (settings: Settings, { account, show }: CodexAccountDetails) =>
  changeLook(settings, account, ({ colour }) => ({
    ...(colour === undefined ? {} : { colour }),
    ...(show ? { showDetails: true } : {}),
  }));

/** The home whose sign-in `account` uses, with ApplyCalm's data folder by its real path. */
const loginHome = (data: string, { home, id }: CodexAccount) => home ?? madeHome(data, id);

/**
 * `id`, or null for the person's own Codex, and each other account on the same sign-in. `own` is
 * the default Codex folder, when it is there.
 */
export function sharingAccounts(
  settings: Settings,
  id: string | null,
  { data, own }: { readonly data: string; readonly own: string | undefined },
): readonly (string | null)[] {
  const home = id === null ? own : loginHome(data, accountIn(settings, id));
  const sharing = accountsOf(settings).filter((item) => loginHome(data, item) === home);
  return [...(id === null || own === home ? [null] : []), ...sharing.map((item) => item.id)];
}

/**
 * The settings with the email and plan hidden for `id`, or for the person's own Codex when null,
 * and for each account on the same sign-in. `own` is the default Codex folder, when it is there.
 */
export function hideAccountDetails(
  settings: Settings,
  id: string | null,
  homes: Parameters<typeof sharingAccounts>[2],
): Settings {
  return sharingAccounts(settings, id, homes)
    .filter((account) => showsDetails(settings, account))
    .reduce<Settings>(
      (current, account) => showAccountDetails(current, { account, show: false }),
      settings,
    );
}

/** The settings with runs on `id`, or on the person's own Codex when `id` is null. */
export function chooseAccount(settings: Settings, id: string | null): Settings {
  const {
    codexAccount: _left,
    openCode: _previous,
    piModel: _pi,
    cliModel: _cli,
    piEffort: _effort,
    cliEffort: _level,
    agentSetup: _setup,
    ...rest
  } = settings;
  if (id === null) return rest;
  accountIn(settings, id);
  return { ...rest, codexAccount: id };
}

/**
 * The account ApplyCalm made whose folder holds the default Codex folder `own`, so its Remove
 * deletes the default folder too, or null. Remove leaves a named account's folder where it is.
 */
export async function defaultHolder(data: string, settings: Settings, own: string) {
  const root = await realpath(data);
  const holder = accountsOf(settings).find(
    (item) => item.home === undefined && within(accountFolder(root, item.id), own),
  );
  return holder === undefined ? null : holder.id;
}

/**
 * The accounts whose home is the default Codex folder `own`, so they share its login: a named one
 * set to it, or one ApplyCalm made whose home it is.
 */
export async function defaultAliases(data: string, settings: Settings, own: string) {
  const root = await realpath(data);
  return accountsOf(settings)
    .filter((item) => loginHome(root, item) === own)
    .map((item) => item.id);
}

/** Deletes an account's folder, with the home ApplyCalm made and the sign-in Codex kept there. */
export function deleteAccountFolder(data: string, id: string): Promise<void> {
  return inProviderOrder(accountProvider(data, id), async () => {
    await rm(accountFolder(await accountRoot(data), id), { recursive: true, force: true });
  });
}

/**
 * The settings without `id`. What follows Settings goes back to the person's own Codex, and a
 * fallback agent on it, the time of its sign-in and the levels of its models go with it. An
 * application or a job search that was set to the account keeps its pick, and its run ends and asks
 * (run-agent.ts).
 */
export function withoutAccount(settings: Settings, id: string): Settings {
  accountIn(settings, id);
  const levelled = withoutSetup(settings, id);
  const { fallback, ...others } = levelled;
  const left = fallback?.account === id ? others : levelled;
  const { codexAccount: _previous, ...rest } = left;
  const kept = settings.codexAccount === id ? rest : left;
  const { [id]: _time, ...signedIn } = settings.signedIn ?? {};
  return {
    ...kept,
    ...(settings.signedIn === undefined ? {} : { signedIn }),
    codexAccounts: accountsOf(kept).filter((account) => account.id !== id),
  };
}

type Erased = Settings | "changed";

interface Removal {
  readonly id: string;
  /** Erases once no change of a setup is under way, or finds that more would go than was said. */
  readonly erasing: (erase: () => Promise<Settings>) => Promise<Erased>;
}

/**
 * Removes the account `id`: its sign-in, its folder and its place in the settings. The settings
 * keep the account until its folder is gone, so a Remove that failed can run again.
 */
export function removeAccount(
  data: string,
  keeper: SettingsKeeper,
  signIns: CodexSignIns,
  { id, erasing }: Removal,
): Promise<Erased | "busy"> {
  accountIn(keeper.current(), id);
  return signIns.removing(id, async () => {
    const root = await realpath(data);
    return signIns.sessions.remove(accountFolder(root, id), () =>
      erasing(async () => {
        await deleteAccountFolder(root, id);
        return keeper.edit((current) => withoutAccount(current, id));
      }),
    );
  });
}
