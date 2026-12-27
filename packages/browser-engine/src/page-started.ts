// Which document of a tab someone began a form in: the person by a press or a key, or a fill by an
// act. The mark belongs to that document, so it goes only as the tab shows another one, whoever has
// the tab meanwhile. Closing the document asks the person first.
import { ABORTED, type Failure, historyOf, type WithHistory } from "./page-owners.ts";

/** A tab's page, by the number Electron counts it with. */
interface StartedPage extends WithHistory {
  readonly id: number;
}

interface FollowedPage extends StartedPage {
  on(event: "destroyed", heard: () => void): unknown;
  on(event: "did-navigate", heard: (event: unknown, url: string) => void): unknown;
  on(
    event: "did-navigate-in-page",
    heard: (event: unknown, url: string, isMainFrame: boolean) => void,
  ): unknown;
  on(event: "did-fail-load", heard: (...failure: Failure) => void): unknown;
}

interface Shown {
  /** How many documents the tab showed. */
  visit: number;
  started: boolean;
  /** The addresses of the started documents, by their places in the tab's history. */
  readonly at: Map<number, string>;
}

const tabs = new WeakMap<object, Shown>();
// The tabs with a started form on show, by their pages' numbers.
const began = new Set<number>();

function shownIn(page: object): Shown {
  const known = tabs.get(page);
  if (known !== undefined) return known;
  const made: Shown = { visit: 0, started: false, at: new Map() };
  tabs.set(page, made);
  return made;
}

/** Keeps where the document on show stands, with no place the tab's history has no more. */
function keep(page: StartedPage, shown: Shown): void {
  if (shown.started) began.add(page.id);
  else began.delete(page.id);
  const { urls, active } = historyOf(page);
  if (shown.started) shown.at.set(active, urls[active] ?? "");
  else shown.at.delete(active);
  for (const place of shown.at.keys()) if (place >= urls.length) shown.at.delete(place);
}

/** The tab shows another document. Chromium puts back what was typed in one it comes back to. */
function came(page: StartedPage): void {
  const shown = shownIn(page);
  shown.visit += 1;
  const { urls, active } = historyOf(page);
  shown.started = shown.at.has(active) && shown.at.get(active) === urls[active];
  keep(page, shown);
}

export function followStarted(page: FollowedPage): void {
  page.on("did-navigate", () => came(page));
  // Chromium's error page takes the place of the page before.
  page.on("did-fail-load", (...failure) => {
    const [, code, , , isMainFrame] = failure;
    if (isMainFrame && code !== ABORTED) came(page);
  });
  page.on("did-navigate-in-page", (_event, _url, isMainFrame) => {
    if (isMainFrame) keep(page, shownIn(page));
  });
  page.on("destroyed", () => began.delete(page.id));
}

/** Someone began a form in the document `page` shows, or may have. */
export function markStarted(page: StartedPage): void {
  const shown = shownIn(page);
  shown.started = true;
  keep(page, shown);
}

/** ApplyCalm emptied the tab and its history, so Back brings no form of it again. */
export function forgetStarted(page: StartedPage): void {
  const shown = shownIn(page);
  shown.started = false;
  shown.at.clear();
  began.delete(page.id);
}

/** Whether the page the tab `tab` shows is one someone began a form on. */
export const startedIn = (tab: number): boolean => began.has(tab);

export const startedOn = (page: object): boolean => shownIn(page).started;

/** Which document `page` shows, by how many it showed. */
export const visitOf = (page: object): number => shownIn(page).visit;
