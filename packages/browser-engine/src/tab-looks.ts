// The look of a window's browser tabs, and the picture of the one on show.
import type { WebContentsView } from "electron";
import { type Look, pictureOf, setLook } from "./look.ts";
import { pageOf } from "./tab-views.ts";

export interface TabLooks {
  /** Sets the look of the tab on show, and ends once its page is told (look.ts). */
  readonly look: (look: Look) => Promise<void>;
  /** Sets the look of every tab, as a change of the look Settings gives them does. */
  readonly lookAll: (look: Look) => Promise<void>;
  /** A picture of the page on show, a PNG in base64, or none when it has no page to draw. */
  readonly picture: () => Promise<string | undefined>;
}

/** Each look calls `report` at once, as its telling may wait for a renderer or fail. */
export function lookCalls(
  tabs: { readonly views: readonly WebContentsView[]; readonly shown: number },
  report: () => void,
): TabLooks {
  // A closing tab on show has no page to tell or to draw, and no other tab stands for it.
  const shownPage = () => {
    const view = tabs.views[tabs.shown];
    return view && pageOf(view);
  };
  return {
    look: async (look) => {
      const shown = shownPage();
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
      const shown = shownPage();
      return shown === undefined ? undefined : pictureOf(shown);
    },
  };
}
