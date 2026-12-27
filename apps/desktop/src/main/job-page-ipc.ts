// The button of an empty browser tab that opens the job's own page, in that tab (DESIGN.md, the
// browser pane). The job's link can come from a search, so it has to be on the public web, as the
// form's (form-page.ts).
import { addressToOpen } from "@applycalm/browser-engine/address";
import { personsUses } from "@applycalm/browser-engine/box-owner";
import { publicOrFailed } from "@applycalm/browser-engine/navigate";
import type { BrowserTab } from "@applycalm/browser-engine/tab";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { sourceUrlOf } from "@applycalm/core/applications";
import { type BrowserWindow, webContents } from "electron";
import { CHANNELS } from "../shared/bridge.ts";
import { ApplicationIdSchema } from "../shared/job.ts";
import type { JobPagePress } from "../shared/sent-form.ts";
import { LOOKUP_MS } from "./asked-site.ts";
import type { FormPageOptions } from "./form-page-ipc.ts";
import { handle } from "./ipc.ts";
import type { States } from "./tabs-told.ts";
import type { Workspace } from "./workspace.ts";

interface Tabs extends Pick<FormPageOptions, "goesOn" | "profiles"> {
  readonly states: States;
  readonly persons: () => BrowserTab;
  readonly now: () => BrowserTab | undefined;
  readonly open: () => number | undefined;
  readonly onFirst: (tab: BrowserTab) => boolean;
}

export function serveJobPage(
  window: BrowserWindow,
  workspace: Workspace,
  { states, persons, now, open, onFirst, goesOn, profiles }: Tabs,
  /** Opens an address in a tab as the person's own move. */
  moves: (tab: BrowserTab, address: URL) => Promise<void>,
): void {
  /** Which tab is on show, which of its pages, and how often the person used or moved it. */
  const at = () => {
    const tab = now();
    const state = tab && states.get(tab);
    const one = state?.tabs[state.shown];
    const page = one && webContents.fromId(one.id);
    return page && `${one.id} ${one.visit} ${personsUses(page)}`;
  };
  handle(window, CHANNELS.openJobPage, ApplicationIdSchema, async (id): Promise<JobPagePress> => {
    const application = Number(id);
    const before = at();
    const link = await workspace(sourceUrlOf(application));
    const address = link === null ? undefined : addressToOpen(link);
    if (address === undefined) return "failed";
    const resolve = profiles.resolveIn(profiles.of(application));
    const found = await publicOrFailed(address.href, resolve, LOOKUP_MS);
    if (found !== true) return found === false ? "notPublic" : "failed";
    // The person may have gone elsewhere during the lookup, or a turn taken the first tab.
    if (window.isDestroyed() || open() !== application || at() !== before) return "done";
    const tab = persons();
    const first = before === undefined || onFirst(tab);
    if (first && goesOn(application)) return "done";
    if (first) {
      // Tabs that were another application's can have a page beside the first on show.
      tab.show(0);
      tabOwners.movesOn(tab.page.id);
    }
    await moves(tab, address);
    return "done";
  });
}
