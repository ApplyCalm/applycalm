// The page of a form handed over as ready that the browser holds no more, as after the app closed:
// when it counts as gone, and the person's press that opens it again (form-page-ipc.ts).
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { Resolve } from "@applycalm/browser-engine/guard/public";
import { onConfirmedSite } from "@applycalm/browser-engine/guard/site";
import { publicOrFailed } from "@applycalm/browser-engine/navigate";
import { siteSettled } from "@applycalm/core/fork-hold";
import { formOver, readyAs } from "@applycalm/core/page-waits";
import { confirmedSite } from "@applycalm/core/runs";
import type { JobView } from "../shared/job.ts";
import type { FormPress } from "../shared/sent-form.ts";
import { LOOKUP_MS } from "./asked-site.ts";
import type { StoredJob } from "./stored-job.ts";
import type { Workspace } from "./workspace.ts";

/** What the browser has in the first tab of an application, where its form is. */
export interface FormTab {
  readonly address: string;
  /** A reload or a new document in a frame can replace the form at the same address. */
  readonly visit?: readonly [number, number];
  /** Whether the page did not load. */
  readonly failed: boolean;
  /** Whether a fill of the application worked there last. */
  readonly held: boolean;
  /** Whether the person pressed or typed on the page. */
  readonly used: boolean;
  /** The form's address, where the card's button opened the page. */
  readonly opened?: string;
}

/** An event of a run, as the workspace keeps it. */
type Seen = Parameters<typeof formOver>[0][number];

/**
 * Whether the form `runs` handed over last is gone. Once it is noted as gone it stays so, also
 * while the agent fills it again in a tab that it `held` since, until a new one is handed over. One
 * on a site the person said is not the one is a record, whose page nobody needs.
 */
export function formGone(
  runs: readonly { readonly events: readonly Seen[] }[],
  held: boolean,
): boolean {
  const events = runs.flatMap((run) => run.events);
  const at = events.findLastIndex(({ kind }) => kind === "handoff");
  const handoff = events[at];
  if (handoff?.reason !== "ready_to_submit") return false;
  const since = events.slice(at);
  if (formOver(since.filter(({ kind }) => kind !== "formGone"))) return false;
  return !held || since.some(({ kind }) => kind === "formGone" || kind === "pageClosed");
}

/** The part of an address after the # where it names a page, as `#/job/8`, and else nothing. */
const routeOf = ({ hash }: URL) => /^#!?\/(.*?)\/?$/.exec(hash)?.[1] ?? "";

const isUnder = (asked: string, shown: string) =>
  shown === asked || (asked !== "" && shown.startsWith(`${asked}/`));

/**
 * Whether the page at `address` is the form at `form`, or a step under it. The same site can show
 * another posting of the employer, which its path, a part of its query or the page after its # tells
 * apart.
 */
export function sameForm(form: string, address: string): boolean {
  if (!onConfirmedSite(address, [form])) return false;
  const [asked, shown] = [new URL(form), new URL(address)];
  const path = asked.pathname.replace(/\/$/, "");
  const under = shown.pathname === path || shown.pathname.startsWith(`${path}/`);
  return (
    under &&
    isUnder(routeOf(asked), routeOf(shown)) &&
    [...asked.searchParams.keys()].every((key) => {
      const [wanted, values] = [asked.searchParams.getAll(key), shown.searchParams.getAll(key)];
      return wanted.length === values.length && wanted.every((value, at) => values[at] === value);
    })
  );
}

/**
 * Whether `tab` has the page of `form` still. A site may lead it to another address and change that
 * at each step, so a page its button opened counts wherever it led, and so does one on the confirmed
 * `sites` that a fill or the person used. A second load would lose what is typed there.
 */
export function formOpen(form: string, sites: readonly string[], tab: FormTab): boolean {
  if (tab.failed) return false;
  if (tab.opened === form || sameForm(form, tab.address)) return true;
  return (tab.held || tab.used) && onConfirmedSite(tab.address, sites);
}

/**
 * What the page says of the last form of `runs` once the browser has it in `tab` no more, and
 * whether the person took back the yes their last card about its site got.
 */
export async function formShown(
  workspace: Workspace,
  application: number,
  runs: Parameters<typeof siteSettled>[0],
  tab: FormTab | undefined,
): Promise<Pick<JobView, "formGone" | "formOpen" | "siteTaken">> {
  const gone = formGone(runs, tab?.held === true) ? { formGone: true as const } : {};
  if (!siteSettled(runs)) return gone;
  const site = await standingSite(workspace, application);
  if (site === undefined) return { ...gone, siteTaken: true };
  const open = tab !== undefined && formOpen(site.form, site.sites, tab);
  return { ...gone, ...(open && gone.formGone ? { formOpen: true } : {}) };
}

/**
 * What an application stands still for: `needs`, by core's rule, or a form that waits as ready in a
 * page lost while the app ran, as with a change of its browser profile, which core has no note of.
 */
export function needsShown(
  { application, runs, needs }: Pick<StoredJob, "application" | "runs" | "needs">,
  { formGone: gone, siteTaken }: Awaited<ReturnType<typeof formShown>>,
): Pick<JobView, "needs"> {
  const lost = gone && application.status === "ready" && readyAs(runs) === "ready";
  const asks = needs ?? (lost ? (siteTaken ? "siteAgain" : "refill") : undefined);
  return asks === undefined ? {} : { needs: asks };
}

/** The form of `application` and the confirmed sites, while the person's yes to its site stands. */
export async function standingSite(workspace: Workspace, application: number) {
  const { form, sites } = await workspace(confirmedSite(application));
  return form !== undefined && onConfirmedSite(form, sites) ? { form, sites } : undefined;
}

interface OpenSteps {
  readonly resolve: Resolve;
  /** Whether the person still looks at the application, and no turn of it has its page or waits. */
  readonly stands: () => boolean;
  /** Shows the page of `form` where a tab has it already, and gives whether one did. */
  readonly shows: (form: string, sites: readonly string[]) => boolean;
  /** Opens `address`, the one of `form`, and gives whether a page came. */
  readonly moves: (address: URL, form: string) => Promise<boolean>;
}

/**
 * Opens the form of `application` on the site the person confirmed. The agent wrote the address, so
 * it has to be on the public web, as for the agent's own moves. A press overtaken by a turn, by
 * another form or by the person's way elsewhere, moves nothing.
 */
export async function openForm(
  workspace: Workspace,
  application: number,
  { resolve, stands, shows, moves }: OpenSteps,
): Promise<FormPress> {
  const site = await standingSite(workspace, application);
  if (site === undefined) return "notConfirmed";
  if (!stands() || shows(site.form, site.sites)) return "done";
  const address = addressToOpen(site.form);
  if (address === undefined) return "failed";
  const open = (await publicOrFailed(address.href, resolve, LOOKUP_MS)) === true;
  // Asked again after the lookup, as the person may have taken their yes back meanwhile, had the
  // agent fill in this very tab, or opened the page there and typed in it.
  const now = await standingSite(workspace, application);
  if (now === undefined || !onConfirmedSite(site.form, now.sites)) return "notConfirmed";
  if (!stands() || now.form !== site.form || shows(now.form, now.sites)) return "done";
  return open && (await moves(address, site.form)) ? "done" : "failed";
}
