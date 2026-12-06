// Save this job from the browser toolbar (PRD, Journey B step 1; §6.2). On restricted sites
// (LinkedIn, Indeed) it records only the address and tab title into Inbox without reading the page
// or starting a run. On any other web page it starts an application run.
import { addressToOpen } from "@applycalm/browser-engine/address";
import { isRestricted } from "@applycalm/browser-engine/guard/restricted";
import type { TabState } from "@applycalm/browser-engine/tab";
import { addApplication } from "@applycalm/core/applications";
import type { SaveTabJobResult } from "../shared/job.ts";
import type { StartResult } from "./job-start.ts";
import type { Workspace } from "./workspace.ts";

const TITLE_MAX = 200;
const WEB_SCHEME = /^https?:\/\//i;

export interface SaveTabJobServices {
  readonly currentTab: () => TabState | null;
  readonly busy: () => boolean;
  readonly workspace: Workspace;
  readonly start: (sent: string, roleTitle?: string | null) => Promise<StartResult>;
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

/** Saves the page shown in the browser toolbar, respecting the restricted-site rule (§6.2). */
export async function saveTabJob(services: SaveTabJobServices): Promise<SaveTabJobResult> {
  if (services.busy()) return { kind: "none" };
  const page = pageToSave(services.currentTab());
  if (page === undefined) return { kind: "none" };
  if (isRestricted(page.url.hostname)) {
    const application = await services.workspace(
      addApplication({
        company: null,
        roleTitle: page.title,
        location: null,
        sourceUrl: page.url.href,
        status: "inbox",
      }),
    );
    services.changed(application);
    return { kind: "saved", application: String(application) };
  }
  const started = await services.start(page.url.href, page.title);
  if (started.kind !== "started") return { kind: "none" };
  services.changed(started.application);
  return { kind: "started", application: String(started.application) };
}
