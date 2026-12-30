// Hand back can wait for a document, a place in the line or the person's answer. A yes covers
// only the form they saw, even if the site answers while they wait.
import { frameWatchOf } from "@applycalm/browser-engine/frames";
import { visitOf } from "@applycalm/browser-engine/page-started";
import { openPages } from "@applycalm/browser-engine/reach";
import { pendingSends } from "@applycalm/browser-engine/send-watch";
import { tabOwners } from "@applycalm/browser-engine/tab-owners";
import { AT_WORK, statusOf } from "@applycalm/core/applications";
import { dueTurn } from "@applycalm/core/fit";
import { maybeSentIn } from "@applycalm/core/page-waits";
import type { HandBackChoice } from "@applycalm/core/phone-link/live-tab";
import { runsOf, type StoredRun } from "@applycalm/core/runs";
import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import type { Asker } from "./asker.ts";
import type { JobServices } from "./job-ipc.ts";
import type { Current } from "./job-run.ts";
import type { Workspace } from "./workspace.ts";

/** The send and its answer, if any. Dropping a different held form changes neither. */
function sentIn(runs: readonly StoredRun[], pending: readonly number[]): string | undefined {
  const all = runs.flatMap((run) => run.events);
  // As in fillAgain, a later, unsent ready form has a life of its own.
  const ready = all.findLastIndex((e) => e.kind === "handoff" && e.reason === "ready_to_submit");
  const events = all.slice(ready + 1);
  if (pending.length === 0 && !maybeSentIn(events)) return undefined;
  const sent = new Set(events.flatMap((e) => (e.kind === "heldLetGo" ? [e.form] : [])));
  const notes = events.filter(
    (e) =>
      e.kind === "applied" ||
      e.kind === "maybeSent" ||
      e.kind === "heldLetGo" ||
      (e.kind === "heldEnded" && sent.has(e.form)),
  );
  return JSON.stringify([runs.at(-1)?.id, notes, pending]);
}

/** A sign-in can give a job page back without asking for a fill. */
export const atHandBack = (application: number, filling = false) =>
  Effect.gen(function* () {
    if (!AT_WORK.includes(yield* statusOf(application))) return "changed";
    const pending = yield* Effect.promise(() => pendingSends(application));
    const sent = sentIn(yield* runsOf(application), pending);
    if (sent === undefined || (!filling && (yield* dueTurn(application)) !== "fill"))
      return undefined;
    return sent;
  });

export interface AfterSend {
  readonly sent: string;
  readonly samePage: (opening?: boolean) => boolean;
}

interface Asked extends AfterSend {
  readonly application: number;
  readonly tab: number | undefined;
  readonly question: string;
  readonly current: Current;
}

// A phone and the desktop can ask at once. The first decision settles both questions.
const questions = new WeakMap<JobServices["runs"], Map<number, WeakMap<object, Asked>>>();

// A popup or the tab opened from the site card can send the form while the first tab stays put.
function otherForms(application: number, tabs: ReadonlySet<number>) {
  return openPages().flatMap((page) => {
    if (page.isDestroyed()) return [];
    const { id } = page;
    const related = tabs.has(id)
      ? tabOwners.isChild(id) && !tabOwners.isOwn(id)
      : tabOwners.askedOn(id)?.application === application;
    return related ? [[id, page.getURL(), visitOf(page), frameWatchOf(page).commits()]] : [];
  });
}

export function pageAtPress(
  { formTab, runs }: Pick<JobServices, "formTab" | "runs">,
  application: number,
) {
  const unused = runs.line?.unusedSince(application);
  const page = () => {
    const tab = formTab(application);
    const tabs = tabOwners.tabsOfOwner(application);
    const others = otherForms(application, tabs);
    if (tab === undefined && tabs.size === 0 && others.length === 0) return undefined;
    return JSON.stringify([tab?.address, tab?.visit, ...tabs, others]);
  };
  let before = page();
  return (opening = false) => {
    if (unused?.() === false) return false;
    const now = page();
    // A restart can leave no tab. Once the agent takes one, a replacement needs a fresh answer.
    if (opening && before === undefined) before = now;
    return now === before;
  };
}

/** The answer consumes the question, including when the person cancels. */
export function askAfterSend(
  who: { readonly runs: JobServices["runs"]; readonly asker: Asker },
  press: Omit<Asked, "tab" | "question" | "sent">,
  sent: string | undefined,
  choice: HandBackChoice | undefined,
) {
  const seat = who.asker.giving;
  const owner = seat?.connection ?? who.runs;
  const tab = seat?.tab;
  const { application } = press;
  const open = questions.get(who.runs) ?? new Map<number, WeakMap<object, Asked>>();
  const pending = open.get(application) ?? new WeakMap<object, Asked>();
  const old = pending.get(owner);
  const busy = who.runs.line?.waits(application) || who.runs.working(application);
  if (choice === undefined) {
    pending.delete(owner);
    if (sent === undefined) return "fill";
    if (sent === "changed" || busy || !press.current() || !press.samePage()) return "changed";
    questions.set(who.runs, open);
    open.set(application, pending);
    const question = randomUUID();
    pending.set(owner, { ...press, sent, tab, question });
    return { question };
  }
  if (!old || choice.question !== old.question || tab !== old.tab) return "changed";
  pending.delete(owner);
  if (choice.answer === "cancel") return "cancel";
  if (sent !== old.sent || busy || !old.current() || !old.current.unsent() || !old.samePage())
    return "changed";
  open.delete(application);
  return choice.answer;
}

/** A queued Hand back from an earlier start of the app has no answer to rely on. */
export async function sameSend(
  workspace: Workspace,
  application: number,
  yes?: AfterSend,
  opening = false,
) {
  const sent = await workspace(atHandBack(application, opening));
  return sent === yes?.sent && yes?.samePage(opening) !== false;
}
