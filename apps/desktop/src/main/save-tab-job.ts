// Save this job from the browser toolbar (PRD, Journey B step 1): it starts an application run
// from the web page the tab shows.
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { TabState } from "@applycalm/browser-engine/tab";
import type { SaveTabJobResult } from "../shared/job.ts";
import type { StartResult, StartsAs } from "./job-start.ts";

const TITLE_MAX = 200;
const WEB_SCHEME = /^https?:\/\//i;

export interface SaveTabJobServices {
  readonly currentTab: () => TabState | null;
  /** The application whose page that tab shows, or none on New application. */
  readonly openJob: () => number | undefined;
  readonly busy: () => boolean;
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

/** Saves the page shown in the browser toolbar, as a job whose run starts now, in `search` if any. */
export async function saveTabJob(
  services: SaveTabJobServices,
  search: number | null = null,
  chosen?: StartsAs["chosen"],
): Promise<SaveTabJobResult> {
  if (services.busy()) return { kind: "none" };
  const page = pageToSave(services.currentTab());
  const from = services.openJob();
  if (page === undefined) return { kind: "none" };
  const started = await services.start(page.url.href, {
    roleTitle: page.title,
    search,
    chosen,
    from,
  });
  if (started.kind !== "started") return { kind: "none" };
  services.changed(started.application);
  return { kind: "started", application: String(started.application) };
}
