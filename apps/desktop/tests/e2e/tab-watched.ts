// What tab-host.ts does before a run when APPLYCALM_TAB_WATCHED is set, for phone-turns.e2e.ts: a
// viewer watches every tab the run opens, as a phone that shows the tab the agent works in does.
import { writeFileSync } from "node:fs";
import { watchTab } from "@applycalm/browser-engine/pictures";
import { app, type WebContents } from "electron";

/** Writes in `file` how many pictures came of each tab, by the tab's number. */
export function watchEveryTab(file: string): void {
  const came: Record<number, number> = {};
  const watch = (page: WebContents) => {
    const viewer = watchTab(page, {
      mark: async (shown) => shown.mainFrame.frameToken,
      picture: ({ number, tab }) => {
        came[tab] = number;
        writeFileSync(file, JSON.stringify(came));
        viewer.seen(number);
        // So pictures are made all the time, also of a page that draws nothing.
        viewer.renew();
      },
      ended: () => undefined,
    });
  };
  // A window's own page never moves, so it gets no viewer.
  app.on("web-contents-created", (_event, page) => {
    page.once("did-navigate", () => watch(page));
  });
}
