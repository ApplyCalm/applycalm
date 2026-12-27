// The page of a form handed over as ready that the browser holds no more, as after the app closed:
// when it counts as gone, and the person's press that opens it again (form-page-ipc.ts).
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { Resolve } from "@applycalm/browser-engine/guard/public";
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { publicOrFailed } from "@applycalm/browser-engine/navigate";
import { confirmedSite } from "@applycalm/core/runs";
import type { JobView } from "../shared/job.ts";
import type { FormPress } from "../shared/sent-form.ts";
import { LOOKUP_MS } from "./asked-site.ts";
import type { Workspace } from "./workspace.ts";

/** What the browser has of an application's form. */
export interface FormTab {
  /** Whether a turn of the application worked on the page. */
  readonly held: boolean;
  /** The address of the page in its first tab. */
  readonly address: string;
}

/** An event of a run, as the workspace keeps it. */
interface Seen {
  readonly kind: string;
  readonly reason?: string | undefined;
}

/**
 * Whether the form `runs` handed over last is gone. Once it is noted as gone it stays so, also
 * while the agent fills it again in a tab that it `held` since, until a new one is handed over.
 */
export function formGone(
  runs: readonly { readonly events: readonly Seen[] }[],
  held: boolean,
): boolean {
  const events = runs.flatMap((run) => run.events);
  const at = events.findLastIndex(({ kind }) => kind === "handoff");
  const handoff = events[at];
  if (handoff?.reason !== "ready_to_submit") return false;
  return !held || events.slice(at).some(({ kind }) => kind === "formGone");
}

/**
 * Whether the page at `address` is the form at `form`, or a step under it. The same site can show
 * another posting of the employer, which its path or a part of its query tells apart.
 */
export function sameForm(form: string, address: string): boolean {
  if (!onConfirmedSite(address, [form])) return false;
  const [asked, shown] = [new URL(form), new URL(address)];
  const path = asked.pathname.replace(/\/$/, "");
  const under = shown.pathname === path || shown.pathname.startsWith(`${path}/`);
  return (
    under && [...asked.searchParams].every(([key, value]) => shown.searchParams.get(key) === value)
  );
}

/** What the page says of the last form of `runs`, once the browser has it in `tab` no more. */
export async function formShown(
  workspace: Workspace,
  application: number,
  runs: Parameters<typeof formGone>[0],
  tab: FormTab | undefined,
): Promise<Pick<JobView, "formGone" | "formOpen">> {
  if (!formGone(runs, tab?.held === true)) return {};
  const { form } = await workspace(confirmedSite(application));
  const open = form !== undefined && tab !== undefined && sameForm(form, tab.address);
  return { formGone: true, ...(open ? { formOpen: true } : {}) };
}

/** Whether the person's yes to the site of `application`'s form stands. */
export async function siteStands(workspace: Workspace, application: number): Promise<boolean> {
  const { form, sites } = await workspace(confirmedSite(application));
  return form !== undefined && onConfirmedSite(form, sites);
}

interface OpenSteps {
  readonly resolve: Resolve;
  /** Whether the person still looks at the application, and no turn of it has its page or waits. */
  readonly stands: () => boolean;
  /** Shows the page of `form` where a tab has it already, and gives whether one did. */
  readonly shows: (form: string) => boolean;
  readonly moves: (address: URL) => Promise<void>;
}

/**
 * Opens the form of `application` on the site the person confirmed. The agent wrote the address, so
 * it has to be on the public web, as for the agent's own moves. A press overtaken by a turn, or by
 * the person's way elsewhere, moves nothing.
 */
export async function openForm(
  workspace: Workspace,
  application: number,
  { resolve, stands, shows, moves }: OpenSteps,
): Promise<FormPress> {
  const { form = "" } = await workspace(confirmedSite(application));
  if (!(await siteStands(workspace, application))) return "notConfirmed";
  if (!stands()) return "done";
  if (shows(form)) return "done";
  const address = addressToOpen(form);
  if (address === undefined) return "failed";
  const open = (await publicOrFailed(address.href, resolve, LOOKUP_MS)) === true;
  // Asked again after the lookup, as the person may have taken their yes back meanwhile, or had
  // the agent fill in this very tab.
  if (!(await siteStands(workspace, application))) return "notConfirmed";
  if (!stands()) return "done";
  if (!open) return "failed";
  await moves(address);
  return "done";
}
