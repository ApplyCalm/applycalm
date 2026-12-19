import { randomUUID } from "node:crypto";
import { realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join } from "node:path";
import { Effect } from "effect";
import { isLoop, isMissing, isNotFolder, isRefused } from "./file-errors.ts";

export class UnusableHome extends Error {}

// Codex may create its own folder. Resolve its existing parents before taking the session lock.
async function resolved(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch (error) {
    const parent = dirname(path);
    if (isMissing(error) && parent !== path) return join(await resolved(parent), basename(path));
    if (isLoop(error) || isNotFolder(error) || isRefused(error)) throw new UnusableHome();
    throw error;
  }
}

export function homePath(env: Readonly<Record<string, string>>) {
  return env["CODEX_HOME"] || join(env["HOME"] || homedir(), ".codex");
}

// Only resolve a path selected by the app. A path sent by a harness must never cause a file read.
export async function codexHome(env: Readonly<Record<string, string>>): Promise<string> {
  const path = homePath(env);
  if (!isAbsolute(path)) throw new UnusableHome();
  return resolved(path);
}

export type CodexSessions = ReturnType<typeof codexSessions>;

// A running Codex can keep billing with an in-memory key after another process signs out.
export function codexSessions() {
  const running = new Map<string, number>();
  const ending = new Map<string, Promise<void>>();
  const during = <A, E>(home: string, task: Effect.Effect<A, E>): Effect.Effect<A, E> =>
    Effect.acquireUseRelease(
      Effect.sync(() => {
        const wait = ending.get(home);
        if (!wait) running.set(home, (running.get(home) ?? 0) + 1);
        return wait;
      }),
      (wait) =>
        wait
          ? Effect.andThen(
              Effect.promise(() => wait),
              during(home, task),
            )
          : task,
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
  // Confirmations identify the default folder without exposing its path to the renderer.
  let current: { home: string; id: string } | undefined;
  const defaultId = (home: string) => {
    if (current?.home !== home) current = { home, id: randomUUID() };
    return current.id;
  };
  return { during, signOut, defaultId };
}
