// Keeps each call the agent makes of ApplyCalm's tools in its run, for the detailed activity view:
// what the agent did and what came of it, by name (run-calls.ts). What the agent typed, chose,
// read or was told never comes here. The browser's tools tell why they refused, so they are kept
// from their own results, and every other tool from the server's word that it went or did not.
import type { ActResult } from "@applycalm/browser-engine/act";
import type { Act } from "@applycalm/browser-engine/guard/act";
import type { NavigateResult } from "@applycalm/browser-engine/navigate";
import type { SnapshotResult } from "@applycalm/browser-engine/snapshot";
import { noteLinked } from "@applycalm/core/asked-link";
import type { CallCame, CallDid } from "@applycalm/core/run-calls";
import { addRunEvent } from "@applycalm/core/runs";
import { siteOf } from "@applycalm/core/site-host";
import type { AfterLook, BrowserRun } from "@applycalm/harness-bridge/tools/browser";
import type { CallHeard } from "@applycalm/harness-bridge/tools/server";
import { Effect } from "effect";
import type { ReaderManager } from "./job-readers.ts";
import type { JobRunOptions } from "./job-run.ts";
import { appTraces, type Mark } from "./traces.ts";

type RefusalOf<Result> = Result extends { readonly refused: infer Reason extends string }
  ? Reason
  : never;
type Refusal =
  | RefusalOf<SnapshotResult>
  | RefusalOf<NavigateResult>
  | RefusalOf<ActResult>
  | RefusalOf<AfterLook>;

const REFUSED: Record<Refusal, CallCame> = {
  persons_tab: "personsTab",
  sensitive_field: "personsField",
  bank_number: "personsField",
  needs_meaning: "notThere",
  unconfirmed_host: "siteNotConfirmed",
  form_taken_back: "siteNotConfirmed",
  not_filling: "addressRefused",
  page_box: "boxWaits",
  page_changed: "readAgain",
  not_read: "readAgain",
  unknown_element: "readAgain",
  unknown_link: "readAgain",
  no_page: "noPage",
  read_timed_out: "noPage",
  host_not_found: "noPage",
  not_public: "notPublic",
  managed_site: "managedSite",
  not_web: "addressRefused",
  not_a_home_address: "addressRefused",
  unnamed_host: "addressRefused",
  download: "fileAddress",
  page_asks_to_stay: "pageStays",
  no_such_option: "noOption",
  answer_not_kept: "notHeld",
  field_changed: "notHeld",
  not_a_field: "notThere",
  not_a_choice: "notThere",
  not_a_file_field: "notThere",
  no_file_field: "notThere",
  answer_button: "notThere",
  list_button: "notThere",
  // ApplyCalm pressed, and the page opened nothing.
  part_not_opened: "failed",
  part_stays_closed: "notThere",
  drawn_list: "notThere",
  only_suggests: "notThere",
  not_on_slider: "notThere",
  focus_taken: "notThere",
  read_only: "notThere",
  acts_elsewhere: "notThere",
  not_focusable: "notThere",
  not_a_moving_key: "notThere",
  line_break_in_field: "notThere",
  outside_application_folder: "fileRefused",
  not_a_file: "fileRefused",
  other_file_type: "fileRefused",
  in_downloads: "fileRefused",
  waits_for_yes: "notAllowed",
  not_allowed: "notAllowed",
  no_yes_came: "notAllowed",
  changed_since_yes: "readAgain",
  looked_at_others: "afterLook",
};

/** What came of a read, a move or an act, by its own result. */
function cameOf(result: SnapshotResult | NavigateResult | ActResult | AfterLook): CallCame {
  if ("refused" in result) return REFUSED[result.refused];
  // A page that says nothing of the answer as it sends its form did not take it for certain.
  if ("pagePosted" in result) return result.kept === false ? "sendsNotHeld" : "pageSends";
  if ("handoff" in result)
    return result.handoff === "button_needs_human" ? "personsButton" : "siteNotConfirmed";
  return "failed" in result ? "failed" : "done";
}

function didOf(action: Act): CallDid {
  if (action.kind === "check") return action.checked ? "tick" : "untick";
  const did: Record<Exclude<Act["kind"], "check">, CallDid> = {
    type: "type",
    select: "choose",
    upload: "attach",
    scroll: "scroll",
    click: "pressButton",
    press: "pressKey",
  };
  return did[action.kind];
}

const TOOLS = new Map<string, CallDid>([
  ["ac_job_record", "keepJob"],
  ["ac_route_propose", "findRoute"],
  ["ac_site_confirm", "askSite"],
  ["ac_profile_get", "readProfile"],
  ["ac_experience_search", "searchExperience"],
  ["ac_resume_list", "listCvs"],
  ["ac_resume_propose", "suggestCv"],
  ["ac_resume_propose_diff", "changeCv"],
  ["ac_qa_lookup", "findAnswers"],
  ["ac_ask_user", "askPerson"],
  ["ac_send_to_user", "tellPerson"],
  ["ac_handoff", "handOver"],
  ["ac_playbook_get", "readPlaybook"],
  ["ac_pack_prepare", "preparePack"],
  ["ac_email_draft", "draftEmail"],
  ["ac_delegate", "startHelper"],
  ["ac_task_status", "checkHelper"],
]);

// Each adds a line of its own to the feed.
const LINES = ["ac_problem_report", "ac_schedule_task"];

type Kept = Pick<JobRunOptions, "workspace" | "changed">;
interface CallScope {
  readonly application: number;
  readonly run: number;
  /** The folder of the turn, by which the traces know it. */
  readonly cwd: string;
}

const keeper =
  ({ workspace, changed }: Kept, { application, run, cwd }: CallScope) =>
  async (did: CallDid, came: CallCame, began?: Mark) => {
    appTraces.call(cwd, { did, came, began });
    // A call still in flight as its turn ends has no run at work to join.
    const adding = addRunEvent(run, { kind: "call", did, came }).pipe(
      Effect.catchTag("RunEnded", () => Effect.void),
    );
    await workspace(adding);
    changed(application);
  };

/** Keeps each call of a tool other than the browser's in run `scope.run`. */
export function toolCalls(kept: Kept, scope: CallScope): CallHeard {
  const keep = keeper(kept, scope);
  return async (tool, done) => {
    const did = TOOLS.get(tool);
    if (did !== undefined) await keep(did, done ? "done" : "failed");
    // The run keeps a look at another application, a problem the agent tells of and what it
    // schedules itself, and the open page shows it at once.
    else if (tool.startsWith("ac_thread_") || LINES.includes(tool)) kept.changed(scope.application);
  };
}

interface Reads {
  readonly options: Kept;
  readonly readers: Pick<ReaderManager, "ledHosts">;
}

/**
 * `heard`, which first keeps on a new site card whether a page the agent read led there: the job's
 * own page at `link`, or a page of another site whose links name this one.
 */
export function sitesLinked(
  { options: { workspace }, readers }: Reads,
  { run, link, application }: Pick<CallScope, "run" | "application"> & { readonly link: string },
  heard: CallHeard,
): CallHeard {
  return async (tool, done) => {
    if (tool === "ac_site_confirm" && done) {
      const led = [siteOf(link), ...readers.ledHosts(application)];
      await workspace(noteLinked({ application, run }, led));
    }
    await heard(tool, done);
  };
}

// The results of acts the run keeps already, which the agent may still ask after.
const keptBefore = new WeakSet<object>();

/** Keeps an act in run `scope.run` as it ran, when the agent's call of it had left (step-asks.ts). */
export function actUnheard(kept: Kept, scope: CallScope) {
  const keep = keeper(kept, scope);
  return async (action: Act, result: ActResult) => {
    keptBefore.add(result);
    await keep(didOf(action), cameOf(result));
  };
}

/** `base`, the browser's tools of run `scope.run`, with each call kept in the run once it ends. */
export function browserCalls(kept: Kept, scope: CallScope, base: BrowserRun): BrowserRun {
  const keep = keeper(kept, scope);
  const keeping = async <Result extends SnapshotResult | NavigateResult | ActResult | AfterLook>(
    did: CallDid,
    call: () => Promise<Result>,
  ) => {
    const began = appTraces.mark();
    const result = await call().catch(async (error: unknown) => {
      await keep(did, "failed", began);
      throw error;
    });
    // The agent calls again to go on waiting for the person, so only the last call says what came.
    const waits = "refused" in result && result.refused === "waits_for_yes";
    if (!waits && !keptBefore.has(result)) await keep(did, cameOf(result), began);
    return result;
  };
  return {
    handsOver: base.handsOver,
    snapshot: () => keeping("readPage", () => base.snapshot()),
    navigate: (target) => keeping("openPage", () => base.navigate(target)),
    act: (action) => keeping(didOf(action), () => base.act(action)),
  };
}
