// A copy of its application the agent suggests, to try another CV, or the CV of a copy for use in
// the original (ARCHITECTURE §3.6). Each has a card, and a yes does what the person's own press does
// (fork-steps.ts). Nothing is copied or brought back before that.
import {
  cvBackTo,
  type NoCopy,
  type NoCvBack,
  noCopyNow,
  NotForOriginal,
  useInOriginal,
} from "@applycalm/core/agent-copies";
import { AT_WORK, listApplications, statusOf } from "@applycalm/core/applications";
import { type NoYes, noBefore } from "@applycalm/core/approval-no";
import { answerApproval, answerWith } from "@applycalm/core/approvals";
import { forkWith, listKin } from "@applycalm/core/forks";
import { personsWordsInto } from "@applycalm/core/message-steer";
import { applicationIds } from "@applycalm/core/other-applications";
import type { Copied, CopyAction, ThreadCalls } from "@applycalm/harness-bridge/tools/threads";
import { Effect } from "effect";
import type { TurnRun } from "./job-browser.ts";
import { activityOf, refresh, type Runs } from "./job-tools.ts";
import { knownNames } from "./looked-names.ts";
import { type CardEnded, oneCard } from "./one-card.ts";
import type { Waits } from "./proposed-jobs.ts";

/** The cards about copies one turn may show, so no page has them shown on and on. */
export const MOST_COPIES = 3;

const no = (message: string): Copied => ({ status: "no", message });
const ANOTHER_WAITS =
  "Another card of yours still waits for the person's answer. Go on with your task, and suggest this once they answered.";
const NO_MORE = `You asked the person about copies ${MOST_COPIES} times in this turn, which is the most. Go on with your task.`;

type Ended = NoYes | "overtaken";
const ENDED: Record<CopyAction, Record<Ended, string>> = {
  copy: {
    refused:
      "The person said no to a copy, so ApplyCalm made none. Don't suggest one again unless they ask you to.",
    unanswered:
      "The card ended with no answer, so ApplyCalm made no copy. Don't suggest it again. Tell the person that none was made.",
    overtaken:
      "The person said yes, but ApplyCalm could not make the copy. Don't suggest it again. Tell the person that none was made.",
  },
  use_in_original: {
    refused:
      "The person said no to using this CV in the original application, so nothing changed there. Don't suggest it again unless they ask you to.",
    unanswered:
      "The card ended with no answer, so nothing changed in the original application. Don't suggest it again. Tell the person so.",
    overtaken:
      "The person said yes, but ApplyCalm could not use this CV in the original application. Don't suggest it again. Tell the person that nothing changed there.",
  },
};
const NO_COPY: Record<NoCopy, string> = {
  early:
    "This application can be copied once its CV is proposed and the way to apply is known. Go on with your task.",
  closed: "The job's posting closed, so this application can't be copied. Tell the person so.",
};
const NO_CV_BACK: Record<NoCvBack, string> = {
  none: "There is no original to use this CV in: this application is no copy, its original was deleted, or it has no tailored CV yet. Tell the person so.",
  unapproved:
    "The person has not approved the CV of this copy yet. Ask them to approve it here first. After that it can go to the original.",
  reviewing:
    "The original application holds the CV of a copy that the person still reviews there. Tell them that this CV can go there once they approved that one or kept the CV they had.",
  sent: "The original application was sent, or may have been, so its CV can't change. Tell the person so.",
  archived: "The original application is out of work, so its CV can't change. Tell the person so.",
  closed:
    "The posting of the original application closed, so its CV can't change. Tell the person so.",
  working:
    "An agent works on the original application now, or waits to. Its CV can change once that is over. Tell the person so.",
  form: "The form of the original application has its own CV already. Tell the person that this CV can be sent from this copy.",
};

const KINDS = { copy: "copy", use_in_original: "cvBack" } as const;

type Turn = Pick<Runs, "options" | "approvals" | "working" | "driven"> & {
  readonly going: Pick<Runs["going"], "goingOn">;
};
type Scope = Pick<TurnRun, "application" | "run" | "ended">;
type Came = CardEnded<Copied>;

/** Whether an agent works on `application` now, or is about to. */
const busy = (turn: Turn, application: number) =>
  activityOf(turn, application).working || turn.going.goingOn(application);

/** The original the CV of `copy` can go to now, by its names, or why it can't. */
const originalFor = (turn: Turn, copy: number) =>
  turn.options.workspace(
    Effect.gen(function* () {
      const found = yield* cvBackTo(copy);
      if (found.refused !== undefined) return found;
      const { to } = found;
      if (busy(turn, to)) return { refused: "working" } as const;
      const names = knownNames(yield* listApplications, yield* listKin).get(to);
      return { to, company: names?.company ?? null, role: names?.role ?? null };
    }),
  );

/** Asks about a copy, and makes it on the person's yes. */
async function copies({ options, approvals }: Turn, scope: Scope, awayMs: number): Promise<Came> {
  const { workspace, folder, copies: keeps = (copying) => workspace(copying) } = options;
  const { application, run } = scope;
  const onSite = async () => AT_WORK.includes(await workspace(statusOf(application)));
  const asking = approvals.askingToMake({ ...scope, onSite });
  const how = await asking({ kind: "copy" }, AbortSignal.timeout(awayMs), (number) => {
    const kept = (made: number) => answerApproval(run, number, { added: made });
    return keeps(forkWith(folder, application, kept), application);
  });
  if ("ended" in how) return { came: no(ENDED.copy[how.ended]), yes: false };
  refresh(options, how.made);
  return { came: { status: "copied", threadId: how.made }, yes: true };
}

/** Asks about using the CV in the original, and puts it before the person there on their yes. */
async function bringsBack(turn: Turn, scope: Scope, awayMs: number): Promise<Came> {
  const { options, approvals } = turn;
  const { workspace } = options;
  const { application, run } = scope;
  const found = await originalFor(turn, application);
  if (found.refused !== undefined) return { came: no(NO_CV_BACK[found.refused]), yes: false };
  const { to, company, role } = found;
  // No card stays open for an original the person deleted while it was made ready.
  const onSite = async () =>
    (await workspace(applicationIds)).has(to) &&
    AT_WORK.includes(await workspace(statusOf(application)));
  const asking = approvals.askingToMake({ ...scope, onSite });
  const ask = { kind: "cvBack" as const, to, company, role };
  const how = await asking(ask, AbortSignal.timeout(awayMs), async (number) => {
    if (busy(turn, to)) throw new NotForOriginal({ reason: "working" });
    return workspace(answerWith(run, number, useInOriginal(application)));
  });
  if ("ended" in how) return { came: no(ENDED.use_in_original[how.ended]), yes: false };
  refresh(options, how.made);
  return { came: { status: "inOriginal", threadId: how.made }, yes: true };
}

const same = (one: CopyAction, other: CopyAction) => one === other;

/** What the agent of the turn `scope` suggests of copies, on cards of its application. */
export function turnCopies(
  turn: Turn,
  scope: Scope,
  { holdMs, awayMs, gate }: Waits,
): ThreadCalls["copy"] {
  const { workspace } = turn.options;
  const { application, run } = scope;
  return oneCard<CopyAction, Copied>({
    ask: (action) => (action === "copy" ? copies : bringsBack)(turn, scope, awayMs),
    refuses: async (action) => {
      const before = await workspace(noBefore(run, ({ asks }) => asks === KINDS[action]));
      if (before !== undefined) return no(ENDED[action][before]);
      if (action === "copy") {
        const why = await workspace(noCopyNow(application));
        return why && no(NO_COPY[why]);
      }
      const { refused } = await originalFor(turn, application);
      return refused && no(NO_CV_BACK[refused]);
    },
    same,
    closes: same,
    words: () => workspace(personsWordsInto(run)),
    most: MOST_COPIES,
    says: { waits: { status: "waitsForYes" }, another: no(ANOTHER_WAITS), noMore: no(NO_MORE) },
    holdMs,
    gate,
  });
}
