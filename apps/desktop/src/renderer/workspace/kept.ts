// What the person wrote or chose and has not sent, kept per application while the page lives, so a
// switch to another application and back finds it, as T3 Code's draft store keeps each thread's.
// It stays in the page's memory: storing it on disk waits on the owner (docs/t3/composer.md §15).
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";

export interface Kept<T> {
  /** What `key` holds, or the empty value. */
  readonly get: (key: string) => T;
  /** Changes what `key` holds, whether or not a screen shows it now. */
  readonly change: (key: string, by: (now: T) => T) => void;
  readonly subscribe: (heard: () => void) => () => void;
}

/** What lets go of a drawing's drafts in each store, once the drawing is gone. */
const forgets = new Set<(own: string) => void>();

/** Lets go of every draft kept under the key `own` of a drawing, or under one that begins with it. */
export const forgetDrawn = (own: string): void => {
  for (const forget of forgets) forget(own);
};

/** A store of values like `empty`. A value `isEmpty` says is empty is let go of. */
export function keptStore<T>(empty: T, isEmpty: (value: T) => boolean): Kept<T> {
  const values = new Map<string, T>();
  const listeners = new Set<() => void>();
  const get = (key: string) => values.get(key) ?? empty;
  forgets.add((own) => {
    for (const key of values.keys())
      if (key === own || key.startsWith(`${own}/`)) values.delete(key);
  });
  return {
    get,
    change: (key, by) => {
      const next = by(get(key));
      if (isEmpty(next)) values.delete(key);
      else values.set(key, next);
      for (const heard of listeners) heard();
    },
    subscribe: (heard) => {
      listeners.add(heard);
      return () => {
        listeners.delete(heard);
      };
    },
  };
}

/** What `key` holds in `store`, drawn again on each change, and how to change it. */
export function useKept<T>(store: Kept<T>, key: string): readonly [T, (by: (now: T) => T) => void] {
  const value = useSyncExternalStore(store.subscribe, () => store.get(key));
  const change = useCallback((by: (now: T) => T) => store.change(key, by), [store, key]);
  return [value, change];
}

/** Whose drafts a screen keeps: an application's id, or "new" for New application. */
export const DraftOwnerContext = createContext<string | undefined>(undefined);

/**
 * The key the drafts of this screen go under. A drawing names no owner, so each of its boxes
 * keeps its draft for as long as it is drawn.
 */
export function useDraftKey(): string {
  const owner = useContext(DraftOwnerContext);
  const [own] = useState(() => `drawn:${crypto.randomUUID()}`);
  useEffect(() => () => forgetDrawn(own), [own]);
  return owner ?? own;
}
