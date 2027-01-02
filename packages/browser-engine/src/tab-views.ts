// How the views of the tabs lie in the window: the one on show in the browser pane, or at the size
// of the person's phone while it holds that tab (ARCHITECTURE §8).
import type { BrowserWindow, Rectangle, WebContents, WebContentsView } from "electron";
import { markSized } from "./find.ts";
import { MOST_TABS } from "./most-tabs.ts";
import { phoneBounds, type PhoneSize } from "./tab-size.ts";

export interface TabViews {
  readonly views: readonly WebContentsView[];
  readonly shown: number;
  readonly bounds: Rectangle | undefined;
  /** The tab a phone holds, at the phone's size, and where its view was before. */
  sized:
    | { readonly page: number; readonly phone: PhoneSize; readonly before: Rectangle }
    | undefined;
}

/**
 * The view's page. A closing tab's view loses it as Chromium ends the tab's session, a turn or
 * more before the page says it is gone (probed on Electron 45.4.1), whatever Electron's types say.
 */
export const pageOf = (view: WebContentsView): WebContents | undefined => view.webContents;

/**
 * Gives `view` its `bounds`. The page of a hidden view never hears of a new size (Electron 45.4.1),
 * so the view counts as shown for this one call, in which nothing is drawn.
 */
function lay(view: WebContentsView, bounds: Rectangle): void {
  const { width, height } = view.getBounds();
  if (width !== bounds.width || height !== bounds.height) view.setVisible(true);
  view.setBounds(bounds);
}

/**
 * Gives the new `view` the size of the first tab. One that opens while the app shows another screen
 * has none until the browser is back, so it would draw no picture for a phone.
 */
export function startsAsFirst({ views, sized }: TabViews, view: WebContentsView): void {
  const [first] = views;
  if (first === undefined) return;
  const held = sized !== undefined && sized.page === pageOf(first)?.id;
  lay(view, held ? sized.before : first.getBounds());
}

/** Whether no more tab fits. One for a form `held` for Send it may be one more than the most. */
export const isFull = ({ views }: Pick<TabViews, "views">, held = false): boolean =>
  views.length >= MOST_TABS + (held ? 1 : 0);

/** Shows the tab on show at the bounds, or at the size of the phone that holds it, and no other. */
export function arrange({ views, shown, bounds, sized }: TabViews): void {
  views.forEach((view, index) => {
    const visible = bounds !== undefined && index === shown;
    const page = pageOf(view);
    const pane = visible ? bounds : undefined;
    if (page !== undefined && sized?.page === page.id)
      lay(view, phoneBounds(sized.phone, page.getZoomFactor(), pane, sized.before));
    else if (pane !== undefined) view.setBounds(pane);
    if (page !== undefined && visible) markSized(page);
    view.setVisible(visible);
  });
}

/** Sizes the tab of the page `id` for `phone`. Its page only hears that its window changed size. */
export function sizeFor(tabs: TabViews, id: number, phone: PhoneSize | undefined): void {
  const { sized } = tabs;
  if (sized !== undefined && (sized.page === id || phone !== undefined)) {
    tabs.sized = undefined;
    const back = tabs.views.find((view) => pageOf(view)?.id === sized.page);
    // Which views show is settled below.
    if (back !== undefined) lay(back, sized.before);
  }
  const view = tabs.views.find((one) => pageOf(one)?.id === id);
  if (phone !== undefined && view !== undefined)
    tabs.sized = { page: id, phone, before: view.getBounds() };
  arrange(tabs);
}

/** The tabs' calls for where the one on show lies, which one that is, and the size of a phone's. */
export function viewCalls(
  tabs: TabViews & { shown: number; bounds: Rectangle | undefined },
  report: () => void,
) {
  return {
    place: (bounds: Rectangle | undefined) => {
      tabs.bounds = bounds;
      arrange(tabs);
    },
    show: (index: number) => {
      if (index < 0 || index >= tabs.views.length) return;
      tabs.shown = index;
      arrange(tabs);
      report();
    },
    sizeFor: (id: number, phone: PhoneSize | undefined) => sizeFor(tabs, id, phone),
  };
}

/** Takes each of `views` out of `window` and closes its page, whatever that page asks. */
export function closeAll(window: BrowserWindow, views: WebContentsView[]): void {
  for (const view of views.splice(0)) {
    if (!window.isDestroyed()) window.contentView.removeChildView(view);
    pageOf(view)?.close();
  }
}
