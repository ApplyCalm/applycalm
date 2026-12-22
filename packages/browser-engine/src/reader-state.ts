// What the last read of a tab's page leaves for the acts after it (snapshot.ts).
import type { Seen } from "./elements.ts";
import type { Found } from "./values-page.ts";

// A host's name, without the dot a fully written name ends with, as the guard reads it.
export const hostOf = (address: string) =>
  URL.canParse(address) ? new URL(address).hostname.replace(/\.$/, "") : "";

export interface ReaderState {
  links: ReadonlyMap<string, string>;
  seen: ReadonlyMap<string, Seen> | undefined;
  documents: number;
  /** How many documents the page's frames had committed by the last read. */
  commits: number;
  /** The refs of the fields found the person's in the document, theirs until another one comes. */
  readonly found: Found;
}

/** Forgets the refs found the person's, as a new document comes. */
export function forgetFound(found: Found): void {
  found.theirs.clear();
  found.guarded.clear();
}

/** A reader's state before its first read. */
export function newState(): ReaderState {
  const found: Found = { theirs: new Map(), guarded: new Map() };
  return { links: new Map(), seen: undefined, documents: 0, commits: 0, found };
}

export function resetSnapshot(state: ReaderState): void {
  state.links = new Map();
  state.seen = undefined;
}

/** Takes `read` for the agent, or nothing when the tab left its page while it was read. */
export function applyRead(
  state: ReaderState,
  named: Set<string>,
  read?: { readonly links: ReadonlyMap<string, string>; readonly seen?: ReaderState["seen"] },
): void {
  resetSnapshot(state);
  if (read === undefined) return;
  state.links = read.links;
  state.seen = read.seen;
  for (const address of read.links.values()) if (hostOf(address) !== "") named.add(hostOf(address));
}
