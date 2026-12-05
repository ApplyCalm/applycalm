// Tracks non-restricted child tabs per primary WebContents for the Playwright CDP relay
// (ARCHITECTURE §4.5, Next 14). Imports Electron as types only so snapshot.ts stays pure for Bun tests.
import type { WebContents } from "electron";
import { isRestricted } from "./guard/restricted.ts";
import { type RelayChildren, type RelayTab, relayTabOf } from "./relay.ts";
import { tabOwners } from "./tab-owners.ts";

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

const isRestrictedUrl = (url: string): boolean => {
  const parsed = URL.parse(url);
  return parsed !== null && isRestricted(parsed.hostname.replace(/\.$/, ""));
};

const matchesOwner = (child: WebContents, application: number | undefined): boolean =>
  application === undefined || tabOwners.ownerOf(child.id) === application;

/**
 * Exposes the non-restricted child tabs of `primary` (optionally scoped to `application`) to the
 * Playwright CDP relay.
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

/**
 * Registers `child` under `primary`, detaching pre-commit on any restricted-site navigation or
 * redirect (`did-start-navigation`, `will-redirect`, `did-navigate`) and re-attaching if the tab
 * returns to an allowed site.
 */
export function registerChildTab(
  primary: WebContents,
  child: WebContents,
  initialUrl: string,
): () => void {
  const group = groupOf(primary);
  const record: ChildRecord = { webContents: child, relay: relayTabOf(child) };
  const attach = () => {
    if (group.relays.has(child)) return;
    group.relays.set(child, record);
    for (const listener of group.opened) listener(record);
  };
  const detach = () => {
    if (!group.relays.delete(child)) return;
    for (const listener of group.closed) listener(record);
  };
  if (!isRestrictedUrl(initialUrl)) attach();
  const onStart = (details: { readonly isMainFrame: boolean; readonly url: string }) => {
    if (details.isMainFrame && isRestrictedUrl(details.url)) detach();
  };
  const onNavigate = (_event: unknown, url: string) => {
    if (isRestrictedUrl(url)) detach();
    else attach();
  };
  child.on("did-start-navigation", onStart);
  child.on("will-redirect", onStart);
  child.on("did-navigate", onNavigate);
  return () => {
    child.off("did-start-navigation", onStart);
    child.off("will-redirect", onStart);
    child.off("did-navigate", onNavigate);
    detach();
  };
}
