// Tracks child tabs per primary WebContents for the Playwright CDP relay
// (ARCHITECTURE §4.5, Next 14). Imports Electron as types only so snapshot.ts stays pure for Bun tests.
import type { WebContents } from "electron";
import { type RelayChildren, type RelayTab, relayTabOf } from "./relay.ts";
import { tabOwners } from "./tab-owners.ts";
import { arrange, pageOf, type TabViews } from "./tab-views.ts";

/**
 * The result and any popups it opened leave together, even after the job settled. The page `held`
 * stays, as the person may be typing in it on their phone. So does one of a site card that they
 * used, while its application has the first of these `pages`. Gives the ids of those it closes,
 * which go a moment later.
 */
export function closeOtherSources(
  pages: readonly Pick<WebContents, "id" | "close">[],
  application: number | undefined,
  held?: number,
): number[] {
  const [first] = pages;
  const owner = first && tabOwners.ownerOf(first.id);
  const leaves = pages.filter(({ id }) => {
    const source = tabOwners.sourceOf(id);
    if (id === held || source === undefined || source === application) return false;
    return source !== owner || !tabOwners.keepsAsked(id, source);
  });
  for (const page of leaves) page.close();
  return leaves.map(({ id }) => id);
}

/**
 * Closes the pages opened to look at for another application than `application`. The first tab
 * shows at once in place of one of them, so what the person opens next never loads in a page on its
 * way out. It is then `moved`.
 */
export function leaveSources(
  tabs: TabViews & { shown: number },
  application: number | undefined,
  moved: () => void,
): void {
  leave(tabs, (pages) => closeOtherSources(pages, application, tabs.sized?.page), moved);
}

/** Closes the tabs the person opened by themselves in another application than `application`. */
export function closeOwn(
  pages: readonly Pick<WebContents, "id" | "close">[],
  application: number | undefined,
): number[] {
  const leaves = pages.filter(
    ({ id }) => tabOwners.isOwn(id) && tabOwners.lastOwnerOf(id) !== application,
  );
  for (const page of leaves) page.close();
  return leaves.map(({ id }) => id);
}

/** Closes those as the tabs pass to `application`, and shows the first one in place of one of them. */
export function leaveOwn(
  tabs: TabViews & { shown: number },
  application: number | undefined,
  moved: () => void,
): void {
  leave(tabs, (pages) => closeOwn(pages, application), moved);
}

/** Has `closes` close some of the pages, and shows the first tab where the one on show goes. */
function leave(
  tabs: TabViews & { shown: number },
  closes: (pages: readonly WebContents[]) => readonly number[],
  moved: () => void,
): void {
  const view = tabs.views[tabs.shown];
  const shown = view && pageOf(view)?.id;
  const closed = closes(tabs.views.flatMap((one) => pageOf(one) ?? []));
  if (shown === undefined || !closed.includes(shown)) return;
  tabs.shown = 0;
  arrange(tabs);
  moved();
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
