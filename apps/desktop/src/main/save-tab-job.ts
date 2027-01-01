// Save this job from the browser toolbar (PRD, Journey B step 1): it starts an application run
// from the web page the tab shows.
import type { TabState } from "@applycalm/browser-engine/tab";
import type { SaveTabJobResult } from "../shared/job.ts";
import { pageToSave } from "../shared/sent-job.ts";
import type { StartResult, StartsAs } from "./job-start.ts";
import type { OneAtATime } from "./one-at-a-time.ts";

const TITLE_MAX = 200;

export interface SaveTabJobServices {
  readonly saving: OneAtATime;
  readonly currentTab: () => TabState | null;
  /** The application whose page that tab shows, or none on New application. */
  readonly openJob: () => number | undefined;
  readonly start: (sent: string, as: StartsAs) => Promise<StartResult>;
  readonly changed: (application: number) => void;
}

/** Saves the page shown in the browser toolbar, as a job whose run starts or joins the line. */
export async function saveTabJob(
  services: SaveTabJobServices,
  search: number | null = null,
  choose?: () => Promise<StartsAs["chosen"]>,
): Promise<SaveTabJobResult> {
  const tab = services.currentTab();
  const url = tab === null ? undefined : pageToSave(tab);
  const from = services.openJob();
  if (tab === null || url === undefined) return { kind: "none" };
  const title = tab.title.trim().slice(0, TITLE_MAX);
  // The person can switch tabs while a previous save runs or the agent choice is checked.
  return services.saving.inTurn<SaveTabJobResult>(async () => {
    const started = await services.start(url.href, {
      roleTitle: title === "" ? null : title,
      search,
      chosen: await choose?.(),
      from,
    });
    if (started.kind !== "started") return { kind: "none" };
    services.changed(started.application);
    return { kind: "started", application: String(started.application) };
  });
}
