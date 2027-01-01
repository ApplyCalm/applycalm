// The look of a window's browser tabs, and the picture of the one on show.
import { type Look, pictureOf, setLook } from "./look.ts";
import { pageOf, type TabViews } from "./tab-views.ts";

export interface TabLooks {
  /** Sets the look of the tab on show, and ends once its page is told (look.ts). */
  readonly look: (look: Look) => Promise<void>;
  /** Sets the look of every tab, as a change of the look Settings gives them does. */
  readonly lookAll: (look: Look) => Promise<void>;
  /** A picture of the page on show, a PNG in base64, or none when it has no page to draw. */
  readonly picture: () => Promise<string | undefined>;
}

/** The page of the tab on show, or none while that tab closes, as no other tab stands for it. */
export function shownPage({ views, shown }: Pick<TabViews, "views" | "shown">) {
  const view = views[shown];
  return view && pageOf(view);
}

/** Each look calls `report` at once, as its telling may wait for a renderer or fail. */
export function lookCalls(tabs: Pick<TabViews, "views" | "shown">, report: () => void): TabLooks {
  return {
    look: async (look) => {
      const shown = shownPage(tabs);
      const told = shown === undefined ? undefined : setLook(shown, look);
      report();
      await told;
    },
    lookAll: async (look) => {
      // A closing tab's view has no page to tell, and the report drops it.
      const pages = tabs.views.flatMap((view) => pageOf(view) ?? []);
      const told = pages.map((one) => setLook(one, look));
      report();
      await Promise.all(told);
    },
    picture: async () => {
      const shown = shownPage(tabs);
      return shown === undefined ? undefined : pictureOf(shown);
    },
  };
}
