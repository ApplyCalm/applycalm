// Says to a screen reader that a change was saved after all, as its notice only goes.
import { useSyncExternalStore } from "react";

const SAID_MS = 2000;
let now = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

const watch = (heard: () => void) => {
  listeners.add(heard);
  return () => listeners.delete(heard);
};

function say(next: boolean): void {
  clearTimeout(timer);
  now = next;
  if (next) timer = setTimeout(() => say(false), SAID_MS);
  for (const heard of listeners) heard();
}

export const saySaved = (): void => say(true);

export const useSavedSaid = (): boolean => useSyncExternalStore(watch, () => now);
