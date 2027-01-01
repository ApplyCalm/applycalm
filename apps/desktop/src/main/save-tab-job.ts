// Save this job from the browser toolbar (PRD, Journey B step 1): it starts an application run
// from the web page the tab shows.
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { TabState } from "@applycalm/browser-engine/tab";
import type { SaveTabJobResult } from "../shared/job.ts";
import type { StartResult, StartsAs } from "./job-start.ts";
import type { OneAtATime } from "./one-at-a-time.ts";

const TITLE_MAX = 200;
const WEB_SCHEME = /^https?:\/\//i;

export interface SaveTabJobServices {
  readonly saving: OneAtATime;
  readonly currentTab: () => TabState | null;
  /** The application whose page that tab shows, or none on New application. */
  readonly openJob: () => number | undefined;
  readonly start: (sent: string, as: StartsAs) => Promise<StartResult>;
  readonly changed: (application: number) => void;
}

/** The shown tab's web address and trimmed title, or undefined when no finished web page is open. */
function pageToSave(
  state: TabState | null,
): { readonly url: URL; readonly title: string | null } | undefined {
  if (state === null || state.loading || state.failed !== undefined) return undefined;
  const raw = state.address.trim();
  if (!WEB_SCHEME.test(raw)) return undefined;
  const url = addressToOpen(raw);
  if (url === undefined) return undefined;
  const trimmed = state.title.trim().slice(0, TITLE_MAX);
  return { url, title: trimmed === "" ? null : trimmed };
}

/** Saves the page shown in the browser toolbar, as a job whose run starts or joins the line. */
export async function saveTabJob(
  services: SaveTabJobServices,
  search: number | null = null,
  choose?: () => Promise<StartsAs["chosen"]>,
): Promise<SaveTabJobResult> {
  const page = pageToSave(services.currentTab());
  const from = services.openJob();
  if (page === undefined) return { kind: "none" };
  // The person can switch tabs while a previous save runs or the agent choice is checked.
  return services.saving.inTurn<SaveTabJobResult>(async () => {
    const started = await services.start(page.url.href, {
      roleTitle: page.title,
      search,
      chosen: await choose?.(),
      from,
    });
    if (started.kind !== "started") return { kind: "none" };
    services.changed(started.application);
    return { kind: "started", application: String(started.application) };
  });
}
