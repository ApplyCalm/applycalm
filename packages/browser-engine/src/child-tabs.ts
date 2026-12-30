// Tracks child tabs per primary WebContents for the Playwright CDP relay
// (ARCHITECTURE §4.5, Next 14). Imports Electron as types only so snapshot.ts stays pure for Bun tests.
import type { WebContents } from "electron";
import { type RelayChildren, type RelayTab, relayTabOf } from "./relay.ts";
import { way } from "./on-their-way.ts";
import { startedIn } from "./page-started.ts";
import { tabOwners } from "./tab-owners.ts";
import { arrange, pageOf, type TabViews } from "./tab-views.ts";

/** Which pages stay whatever else holds for them, by their ids. */
export type Stays = (id: number) => boolean;

const none: Stays = () => false;

/**
 * The page a phone holds, as the person may be typing in it there, and one whose form is on its way
 * to an employer or may follow its file, which a close would drop.
 */
export const heldIn =
  ({ sized }: Pick<TabViews, "sized">): Stays =>
  (id) =>
    id === sized?.page || way.holds(id);

/** The page `shown` in the window, while the person types there or its application is at work. */
export const usedNow =
  (shown: number | undefined): Stays =>
  (id) =>
    id === shown && (startedIn(id) || tabOwners.ownerOf(id) !== undefined);

/**
 * The result and any popups it opened leave together, even after the job settled. One that `stays`
 * is left there, and so is one of a site card that the person used, while its application has the
 * first of these `pages`. Gives the ids of those it closes, which go a moment later.
 */
export function closeOtherSources(
  pages: readonly Pick<WebContents, "id" | "close">[],
  application: number | undefined,
  stays: Stays = none,
): number[] {
  const [first] = pages;
  const owner = first && tabOwners.ownerOf(first.id);
  const leaves = pages.filter(({ id }) => {
    const source = tabOwners.sourceOf(id);
    if (source === undefined || source === application || stays(id)) return false;
    return source !== owner || !tabOwners.keepsAsked(id, source);
  });
  for (const page of leaves) page.close();
  return leaves.map(({ id }) => id);
}

/**
 * Closes the pages opened to look at for another application than `application`. The first tab
 * shows at once in place of one of them, so what the person opens next never loads in a page on its
 * way out. It is then `moved`. One that `stays` is left there.
 */
export function leaveSources(
  tabs: TabViews & { shown: number },
  application: number | undefined,
  moved: () => void,
  stays: Stays = none,
): void {
  const held = heldIn(tabs);
  leave(
    tabs,
    (pages) => closeOtherSources(pages, application, (id) => held(id) || stays(id)),
    moved,
  );
}

type Pages = readonly Pick<WebContents, "id" | "close">[];

/** Closes those of `pages` that `goes`, and gives their ids. */
function closeThose(pages: Pages, goes: (id: number) => boolean): number[] {
  const leaves = pages.filter(({ id }) => goes(id));
  for (const page of leaves) page.close();
  return leaves.map(({ id }) => id);
}

/**
 * Closes the tabs the person opened by themselves in another application than `application`, and the
 * windows its pages opened, but for one with something typed in it. One that `stays` is left there.
 */
export const closeOwn = (
  pages: Pages,
  application: number | undefined,
  stays: Stays = none,
): number[] =>
  closeThose(pages, (id) => {
    const goes = tabOwners.isOwn(id) || (tabOwners.isBeside(id) && !startedIn(id));
    return goes && tabOwners.lastOwnerOf(id) !== application && !stays(id);
  });

/**
 * Closes both kinds of the applications that left work, but `application`, unless one `stays`. So
 * goes one with nothing typed in it that was held as the first of these `pages` went to another
 * application than its own.
 */
export function closeOver(pages: Pages, application: number | undefined, stays: Stays): number[] {
  const [first] = pages;
  const has = first && tabOwners.ownerOf(first.id);
  return closeThose(pages, (id) => {
    const owner = tabOwners.ownerOf(id);
    const goes = owner === undefined || (owner !== has && !startedIn(id));
    const other = tabOwners.isBeside(id) && tabOwners.lastOwnerOf(id) !== application;
    return other && goes && !stays(id);
  });
}

/** `closeOwn` as the tabs pass to `application`. The first shows in place of one that goes. */
export function leaveOwn(
  tabs: TabViews & { shown: number },
  application: number | undefined,
  moved: () => void,
): void {
  leave(tabs, (pages) => closeOwn(pages, application, heldIn(tabs)), moved);
}

/** `closeOver` in the same way, but for those whose minute still `runs` or that are used now. */
export function leaveOver(
  tabs: TabViews & { shown: number },
  application: number | undefined,
  runs: Stays,
  moved: () => void,
): void {
  const view = tabs.bounds === undefined ? undefined : tabs.views[tabs.shown];
  const each = [heldIn(tabs), usedNow(view && pageOf(view)?.id), runs];
  const stays = (id: number) => each.some((one) => one(id));
  leave(tabs, (pages) => closeOver(pages, application, stays), moved);
}

/** What a set of tabs does as an application leaves it, and whether one of its pages has to stay. */
export const leaveCalls = (tabs: TabViews & { shown: number }, moved: () => void) => ({
  closeOtherSources: (application: number | undefined, stays?: Stays) =>
    leaveSources(tabs, application, moved, stays),
  closeOtherOwn: (application: number | undefined) => leaveOwn(tabs, application, moved),
  closeOver: (open: number | undefined, runs: Stays) => leaveOver(tabs, open, runs, moved),
  held: () => {
    const held = heldIn(tabs);
    return tabs.views.some((view) => {
      const page = pageOf(view);
      return page !== undefined && held(page.id);
    });
  },
});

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
