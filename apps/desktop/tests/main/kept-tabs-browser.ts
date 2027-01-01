// The browser the tests of the kept tabs play: sets of tabs with no page of Electron's.
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { keptTabs } from "../../src/main/kept-tabs.ts";

/** How many sets it keeps beside those of the turns at work. */
export const MOST_KEPT = 5;

const pageOf = (id: number) => ({ id, isDestroyed: () => false });

/** The sets that closed, by their first pages, and what the close of one `leads` to at once. */
function closing() {
  const closed: number[] = [];
  const closes: { leads?: () => void } = {};
  const close = ({ page }: { readonly page: { readonly id: number } }) => {
    closed.push(page.id);
    closes.leads?.();
    tabOwners.forget(page.id);
  };
  return { closed, closes, close };
}

/** Whether another application than `by` had the tab of `page` last. */
const isOther = ({ id }: { readonly id: number }, by?: number) => tabOwners.lastOwnerOf(id) !== by;

/** Tabs whose pages count up from `first`, where the applications in `waiting` keep theirs. */
export function browser(first: number) {
  const waiting = new Set<number>();
  /** The applications whose turn is under way. */
  const working = new Set<number>();
  /** The first pages that hold a form on their application's own line. */
  const forms = new Set<number>();
  const popups = new Map<number, number[]>();
  /** The application whose page each tab shows. */
  const shows = new Map<number, number>();
  /** The browser profile of each application that is not in the first one. */
  const profiles = new Map<number | undefined, string>();
  const { closed, closes, close } = closing();
  /** The first pages beside which the person looks at another one. */
  const looked = new Set<number>();
  /** The first pages of the sets whose application Undo can bring back with what was typed. */
  const undoing = new Set<number>();
  /** The first pages of the sets with a page a phone holds, or a form on its way from one. */
  const held = new Set<number>();
  /** The first pages of the sets that only the application which left them may take. */
  const theirs = new Set<number>();
  /** Which application each first page was given to, in order. */
  const given: [number, number | undefined][] = [];
  let made = 0;
  const tabs = keptTabs(
    {
      most: MOST_KEPT,
      open: (profile) => ({ profile, page: pageOf(first + (made += 1) - 1) }),
      close,
      profileOf: (application) => profiles.get(application) ?? "1",
      alone: ({ page }) => !popups.has(page.id),
      looked: ({ page }) => looked.has(page.id),
      undoing: ({ page }) => undoing.has(page.id),
      held: ({ page }, by) => held.has(page.id) || (theirs.has(page.id) && isOther(page, by)),
      given: ({ page }, application) => void given.push([page.id, application]),
    },
    {
      holds: (id) => waiting.has(id),
      works: (id) => working.has(id),
      holdsForm: (id, tab) => forms.has(tab) && tabOwners.ownerOf(tab) === id,
    },
    ({ id }) => (popups.get(id) ?? []).map(pageOf),
    ({ id }) => shows.get(id),
  );
  /** A turn of `application` starts and binds its page, as its reader does. */
  const turn = (application: number) => {
    const { id } = tabs.take(application).page;
    tabOwners.bindPrimary(id, application);
    return id;
  };
  const end = () => {
    for (const { page } of tabs.all()) tabOwners.forget(page.id);
  };
  const sets = {
    tabs,
    waiting,
    working,
    forms,
    popups,
    looked,
    undoing,
    held,
    theirs,
    given,
    shows,
    profiles,
    closed,
    closes,
  };
  return { ...sets, turn, end };
}
