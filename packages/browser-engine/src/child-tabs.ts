// Tracks child tabs per primary WebContents for the Playwright CDP relay
// (ARCHITECTURE §4.5, Next 14). Imports Electron as types only so snapshot.ts stays pure for Bun tests.
import type { WebContents } from "electron";
import { type RelayChildren, type RelayTab, relayTabOf } from "./relay.ts";
import { tabOwners } from "./tab-owners.ts";

/**
 * The result and any popups it opened leave together, even after the job settled. The page `held`
 * stays, as the person may be typing in it on their phone. So does one of a site card, which they
 * may have filled in, while its application has the first of these `pages`.
 */
export function closeOtherSources(
  pages: readonly Pick<WebContents, "id" | "close">[],
  application: number | undefined,
  held?: number,
) {
  const [first] = pages;
  const owner = first && tabOwners.ownerOf(first.id);
  for (const page of pages) {
    if (page.id === held) continue;
    const source = tabOwners.sourceOf(page.id);
    if (source === undefined || source === application) continue;
    if (tabOwners.askedOn(page.id) === undefined || source !== owner) page.close();
  }
}

interface ChildRecord {
  readonly webContents: WebContents;
  readonly relay: RelayTab;
}

interface ChildGroup {
  readonly relays: Map<WebContents, ChildRecord>;
  readonly opened: Set<(child: ChildRecord) => void>;
  readonly closed: Set<(child: ChildRecord) => void>;
}

const childGroups = new WeakMap<WebContents, ChildGroup>();

const groupOf = (primary: WebContents): ChildGroup => {
  const existing = childGroups.get(primary);
  if (existing !== undefined) return existing;
  const created: ChildGroup = { relays: new Map(), opened: new Set(), closed: new Set() };
  childGroups.set(primary, created);
  return created;
};

const matchesOwner = (child: WebContents, application: number | undefined): boolean =>
  application === undefined || tabOwners.ownerOf(child.id) === application;

/**
 * Exposes the child tabs of `primary` (optionally scoped to `application`) to the Playwright CDP
 * relay.
 */
export function childrenOf(primary: WebContents, application?: number): RelayChildren {
  const group = groupOf(primary);
  return {
    current: () =>
      [...group.relays.values()]
        .filter((record) => matchesOwner(record.webContents, application))
        .map((record) => record.relay),
    onOpened: (listener) => {
      const filtered = (record: ChildRecord) => {
        if (matchesOwner(record.webContents, application)) listener(record.relay);
      };
      group.opened.add(filtered);
      return () => group.opened.delete(filtered);
    },
    onClosed: (listener) => {
      const forwarded = (record: ChildRecord) => listener(record.relay);
      group.closed.add(forwarded);
      return () => group.closed.delete(forwarded);
    },
  };
}

/** The pages of the child tabs `childrenOf` exposes now. */
export const childPagesOf = (primary: WebContents, application?: number): WebContents[] =>
  [...groupOf(primary).relays.keys()].filter((child) => matchesOwner(child, application));

/** Registers `child` under `primary`, until the returned stop. */
export function registerChildTab(primary: WebContents, child: WebContents): () => void {
  const group = groupOf(primary);
  const record: ChildRecord = { webContents: child, relay: relayTabOf(child) };
  group.relays.set(child, record);
  for (const listener of group.opened) listener(record);
  return () => {
    if (!group.relays.delete(child)) return;
    for (const listener of group.closed) listener(record);
  };
}
