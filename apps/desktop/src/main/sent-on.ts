// A message the agent of one application writes for the agent of another (ARCHITECTURE §3.6). Its card
// shows the whole message, and nothing is kept there before the person's yes. After it the message
// goes the way of one they send there themselves, marked as another agent's.
import { sendOn } from "@applycalm/core/agent-messages";
import { AT_WORK, listApplications, statusOf } from "@applycalm/core/applications";
import { noBefore } from "@applycalm/core/approval-no";
import { canWait } from "@applycalm/core/attention";
import { listKin } from "@applycalm/core/forks";
import { personsWordsInto } from "@applycalm/core/message-steer";
import { applicationIds } from "@applycalm/core/other-applications";
import type { Queued, QueuedWords, ThreadCalls } from "@applycalm/harness-bridge/tools/threads";
import { Effect } from "effect";
import type { TurnRun } from "./job-browser.ts";
import type { Runs } from "./job-tools.ts";
import { knownNames } from "./looked-names.ts";
import { oneCard } from "./one-card.ts";
import type { Waits } from "./proposed-jobs.ts";

/** The messages for other applications one turn may ask about, so no page has cards shown on and on. */
export const MOST_SENT = 5;

const no = (message: string): Queued => ({ status: "no", message });
const NOT_AT_WORK =
  "That application is not at work, so no agent would read a message there. Tell the person so.";
const ANOTHER_WAITS =
  "Another card of yours still waits for the person's answer. Go on with your task, and send this message once they answered.";
const NO_MORE = `You asked the person about ${MOST_SENT} messages in this turn, which is the most. Go on with your task.`;
const WORDS = {
  refused:
    "The person said no to this message, so ApplyCalm did not send it. Write none for that application again unless they ask you to.",
  unanswered:
    "The card ended with no answer, so ApplyCalm sent nothing. Don't send it again. Tell the person that it was not sent.",
  overtaken:
    "The person said yes, but ApplyCalm could not send this message. Don't send it again. Tell the person that it was not sent.",
};

/** The names the person knows application `id` by, as their list shows it, or none once out of work. */
const namesOf = (id: number) =>
  Effect.gen(function* () {
    if (!(yield* canWait(id))) return undefined;
    return knownNames(yield* listApplications, yield* listKin).get(id);
  });

/** The messages of the turn `scope` for other applications, on cards of its own. */
export function turnMessages(
  { options: { workspace }, approvals }: Pick<Runs, "options" | "approvals">,
  { application, run, ended }: Pick<TurnRun, "application" | "run" | "ended">,
  { holdMs, awayMs, gate }: Waits,
): ThreadCalls["queue"] {
  const atWork = async () => AT_WORK.includes(await workspace(statusOf(application)));
  return oneCard<QueuedWords, Queued>({
    ask: async ({ to, text }) => {
      const names = await workspace(namesOf(to));
      if (names === undefined) return { came: no(NOT_AT_WORK), yes: false };
      const { company, role } = names;
      const ask = { kind: "message" as const, to, company, role, text };
      const send = sendOn({ from: application, to, text });
      // No card opens for an application the person deleted while it was made ready.
      const onSite = async () => (await workspace(applicationIds)).has(to) && (await atWork());
      const asking = approvals.askingToSend({ application, run, ended, onSite });
      const how = await asking(ask, AbortSignal.timeout(awayMs), send);
      return how === "sent"
        ? { came: { status: "queued" }, yes: true }
        : { came: no(WORDS[how]), yes: false };
    },
    refuses: async ({ to }) => {
      const before = await workspace(
        noBefore(run, (asked) => asked.asks === "message" && asked.to === to),
      );
      if (before !== undefined) return no(WORDS[before]);
      return (await workspace(canWait(to))) ? undefined : no(NOT_AT_WORK);
    },
    same: (one, other) => one.to === other.to && one.text === other.text,
    // The agent can put it in other words, and the person answered whether to write there at all.
    closes: (one, other) => one.to === other.to,
    words: () => workspace(personsWordsInto(run)),
    most: MOST_SENT,
    says: { waits: { status: "waitsForYes" }, another: no(ANOTHER_WAITS), noMore: no(NO_MORE) },
    holdMs,
    gate,
  });
}
