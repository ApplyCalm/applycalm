import { randomUUID } from "node:crypto";
import { access, constants, lstat, mkdir, realpath, stat } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import { dirname, isAbsolute, join, win32 } from "node:path";
import { Effect } from "effect";
import type { CodexAccountRef, Settings } from "../shared/settings.ts";
import {
  CodexHomeChanged,
  defaultHolder,
  hideAccountDetails,
  sharingAccounts,
  within,
} from "./codex-accounts.ts";
import { isFileError, isMissing } from "./file-errors.ts";
import type { OwnTools } from "./own-tools.ts";
import type { SettingsKeeper } from "./settings-store.ts";
import { takesFiles } from "./takes-files.ts";

export class UnusableHome extends Error {}

// A dangling link could redirect a login if its target appears after this check.
async function absent(path: string) {
  try {
    await lstat(path);
    return false;
  } catch (error) {
    if (isMissing(error)) return true;
    throw error;
  }
}

export function homePath(
  env: Readonly<Record<string, string>>,
  platform: NodeJS.Platform = process.platform,
  windowsProfile?: string,
) {
  if (platform === "win32") {
    // Codex asks Windows for the profile folder. USERPROFILE can point to a different account.
    const path = env["CODEX_HOME"] || win32.join(windowsProfile ?? userInfo().homedir, ".codex");
    // Node on Windows collapses parent components before stat sees them.
    if (
      !win32.isAbsolute(path) ||
      win32.parse(path).root.length < 2 ||
      path.split(/[\\/]/u).includes("..")
    )
      throw new UnusableHome();
    return path;
  }
  return env["CODEX_HOME"] || `${env["HOME"] || homedir()}/.codex`;
}

// Only resolve a path selected by the app. A path sent by a harness must never cause a file read.
async function codexFolder(
  env: Readonly<Record<string, string>>,
  canCreate?: (home: string) => boolean,
) {
  const path = homePath(env);
  if (!isAbsolute(path)) throw new UnusableHome();
  try {
    if (!env["CODEX_HOME"] && (await absent(path))) {
      const parent = dirname(path);
      if (!(await stat(parent)).isDirectory()) throw new UnusableHome();
      const home = join(await realpath(parent), ".codex");
      // Codex requires an existing folder whenever we pin CODEX_HOME.
      if (!canCreate?.(home)) return { home, missing: true };
      await mkdir(home, { mode: 0o700 });
      if ((await realpath(path)) !== home) throw new UnusableHome();
      return { home, missing: false };
    }
    // Check the original path before realpath can collapse a file followed by "..".
    if (!(await stat(path)).isDirectory()) throw new UnusableHome();
    const home = await realpath(path);
    await access(home, constants.R_OK | constants.W_OK | constants.X_OK);
    return { home, missing: false };
  } catch (error) {
    if (isFileError(error)) throw new UnusableHome();
    throw error;
  }
}

// `access` checks no Windows folder rules (ACLs), so Codex's folder must also take a file. Any
// file error there leaves the folder as unusable as one `codexFolder` meets.
async function usableFolder(
  env: Readonly<Record<string, string>>,
  canCreate?: (home: string) => boolean,
) {
  const folder = await codexFolder(env, canCreate);
  if (folder.missing) return folder;
  const takes = await takesFiles(folder.home).catch((error: unknown) => {
    if (isFileError(error)) return false;
    throw error;
  });
  if (!takes) throw new UnusableHome();
  return folder;
}

async function unlessUnusable<T>(folder: Promise<T>): Promise<T | undefined> {
  try {
    return await folder;
  } catch (error) {
    if (error instanceof UnusableHome) return undefined;
    throw error;
  }
}

/**
 * The folder a sign-out may clear, checked by its path and access alone. Removing a sign-in needs
 * no new file, and Windows can refuse new files in a folder yet let one go.
 */
export async function signOutFolderOf(env: Readonly<Record<string, string>>) {
  return await unlessUnusable(codexFolder(env));
}

export async function folderOf(
  env: Readonly<Record<string, string>>,
  canCreate?: (home: string) => boolean,
) {
  return await unlessUnusable(usableFolder(env, canCreate));
}

/**
 * The account ApplyCalm made whose folder holds the default Codex folder, or null. Paths alone
 * answer it, so Remove can say what goes while a Codex check still runs.
 */
export async function defaultHolderOf(place: {
  readonly data: string;
  readonly settings: () => Settings;
  readonly tools: Pick<OwnTools, "placed">;
}): Promise<string | null> {
  // A missing or unreadable default folder holds no sign-in for Remove to take with it. One Codex
  // can't save in still can.
  const own = (await unlessUnusable(codexFolder(place.tools.placed("codex"))))?.home;
  return own === undefined ? null : defaultHolder(place.data, place.settings(), own);
}

const loginHomes = async (place: {
  readonly data: string;
  readonly tools: Pick<OwnTools, "placed">;
}) => ({
  data: await realpath(place.data),
  own: (await signOutFolderOf(place.tools.placed("codex")))?.home,
});

/** `account`, and each other one on the same sign-in. */
export const onSameSignIn = async (
  place: Parameters<typeof loginHomes>[0] & { readonly settings: () => Settings },
  account: CodexAccountRef,
) => sharingAccounts(place.settings(), account, await loginHomes(place));

/**
 * Takes back the yes to the email and plan of `account`, and of each account on the same sign-in,
 * after every change of the settings asked for before.
 */
export async function forgetDetails(
  place: {
    readonly data: string;
    readonly tools: Pick<OwnTools, "placed">;
    readonly editSettings: SettingsKeeper["edit"];
  },
  account: CodexAccountRef,
): Promise<Settings> {
  const homes = await loginHomes(place);
  return place.editSettings((current) => hideAccountDetails(current, account, homes));
}

export async function codexHome(env: Readonly<Record<string, string>>): Promise<string> {
  return (await usableFolder(env)).home;
}

export type CodexSessions = ReturnType<typeof codexSessions>;

// Confirmations identify the default folder without exposing its path to the renderer.
function defaultIds() {
  let current: { home: string; id: string } | undefined;
  return (home: string) => {
    if (current?.home !== home) current = { home, id: randomUUID() };
    return current.id;
  };
}

interface FolderUse {
  readonly home: string;
  readonly stop: AbortController | undefined;
  readonly done: Promise<void>;
}

// Settings and a job can use the same folder under different names, including the default.
function accountFolders(running: ReadonlyMap<string, number>) {
  const checking = new Set<FolderUse>();
  const deleting = new Set<string>();
  const removed = (home: string) => [...deleting].some((folder) => within(folder, home));
  const using = async <T>(
    home: string,
    task: () => Promise<T>,
    stop?: AbortController,
  ): Promise<T | undefined> => {
    if (removed(home)) return undefined;
    const done = Promise.withResolvers<void>();
    const check = { home, stop, done: done.promise };
    checking.add(check);
    try {
      return await task();
    } finally {
      checking.delete(check);
      done.resolve();
    }
  };
  const remove = async <T>(folder: string, erase: () => Promise<T>): Promise<T | "busy"> => {
    const inside = (home: string) => within(folder, home);
    const checks = [...checking].filter(({ home }) => inside(home));
    if (
      deleting.has(folder) ||
      [...running.keys()].some(inside) ||
      checks.some(({ stop }) => !stop)
    )
      return "busy";
    deleting.add(folder);
    try {
      for (const check of checks) check.stop?.abort();
      await Promise.all(checks.map((check) => check.done));
      return await erase();
    } finally {
      deleting.delete(folder);
    }
  };
  return { using, remove, removed };
}

// A running Codex can keep billing with an in-memory key after another process signs out.
export function codexSessions() {
  const running = new Map<string, number>();
  const ending = new Map<string, Promise<void>>();
  const { using, remove, removed } = accountFolders(running);
  const during = <A, E>(
    home: string,
    task: Effect.Effect<A, E>,
  ): Effect.Effect<A, E | CodexHomeChanged> =>
    Effect.acquireUseRelease(
      Effect.sync(() => {
        if (removed(home)) return new CodexHomeChanged({ home });
        const wait = ending.get(home);
        if (!wait) running.set(home, (running.get(home) ?? 0) + 1);
        return wait;
      }),
      (wait) => {
        if (wait instanceof CodexHomeChanged) return Effect.fail(wait);
        return wait
          ? Effect.andThen(
              Effect.promise(() => wait),
              during(home, task),
            )
          : task;
      },
      (wait) =>
        Effect.sync(() => {
          if (wait) return;
          const left = (running.get(home) ?? 1) - 1;
          if (left === 0) running.delete(home);
          else running.set(home, left);
        }),
    );
  const signOut = async <T>(home: string, logout: () => Promise<T>): Promise<T | "busy"> => {
    if (running.has(home) || ending.has(home)) return "busy";
    const released = Promise.withResolvers<void>();
    ending.set(home, released.promise);
    try {
      return await logout();
    } finally {
      ending.delete(home);
      released.resolve();
    }
  };
  return { during, signOut, using, remove, defaultId: defaultIds() };
}
