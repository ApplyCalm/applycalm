// Tracks non-restricted child tabs per primary WebContents for the Playwright CDP relay
// (ARCHITECTURE §4.5, Next 14). Imports Electron as types only so snapshot.ts stays pure for Bun tests.
import type { WebContents } from "electron";
import { isRestricted } from "./guard/restricted.ts";
import { type RelayChildren, type RelayTab, relayTabOf } from "./relay.ts";

interface ChildGroup {
  readonly relays: Map<WebContents, RelayTab>;
  readonly opened: Set<(child: RelayTab) => void>;
  readonly closed: Set<(child: RelayTab) => void>;
}

const childGroups = new WeakMap<WebContents, ChildGroup>();

const groupOf = (primary: WebContents): ChildGroup => {
  const existing = childGroups.get(primary);
  if (existing !== undefined) return existing;
  const created: ChildGroup = { relays: new Map(), opened: new Set(), closed: new Set() };
  childGroups.set(primary, created);
  return created;
};

const isRestrictedUrl = (url: string): boolean => {
  const parsed = URL.parse(url);
  return parsed !== null && isRestricted(parsed.hostname.replace(/\.$/, ""));
};

/** Exposes the non-restricted child tabs of `primary` to the Playwright CDP relay. */
export function childrenOf(primary: WebContents): RelayChildren {
  const group = groupOf(primary);
  return {
    current: () => [...group.relays.values()],
    onOpened: (listener) => {
      group.opened.add(listener);
      return () => group.opened.delete(listener);
    },
    onClosed: (listener) => {
      group.closed.add(listener);
      return () => group.closed.delete(listener);
    },
  };
}

/** Registers `child` under `primary`, detaching it automatically if it navigates to a restricted site. */
export function registerChildTab(primary: WebContents, child: WebContents): () => void {
  const group = groupOf(primary);
  const relay = relayTabOf(child);
  group.relays.set(child, relay);
  for (const listener of group.opened) listener(relay);
  const detach = () => {
    if (!group.relays.delete(child)) return;
    for (const listener of group.closed) listener(relay);
  };
  const onNavigate = (_event: unknown, url: string) => {
    if (isRestrictedUrl(url)) detach();
  };
  child.on("did-navigate", onNavigate);
  return () => {
    child.off("did-navigate", onNavigate);
    detach();
  };
}
