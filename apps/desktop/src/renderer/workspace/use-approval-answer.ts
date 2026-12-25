import { createContext, use, useEffect, useRef, useState } from "react";
import type { WaitingApproval } from "../../shared/approvals.ts";
import type { ApprovalGiven } from "../../shared/approval-answer.ts";
import { usePageShown } from "../page-shown.ts";
import type { FeedItem } from "../preview/model.ts";
import { pressOnce } from "./choice-press.ts";
import { useRunActions } from "./run-actions.ts";

export type Answer = Pick<ApprovalGiven, "allowed" | "answers">;

/** How long a yes is off once a request is in sight, as long as Firefox waits in its own dialogs. */
const READ_MS = 1000;

/** The requests of the feed that wait on the person, as one word that changes when they do. */
export const WaitingNow = createContext("");

export const waitingNow = (feed: readonly FeedItem[]): string =>
  feed
    .flatMap((item) =>
      item.kind === "approval" && item.waiting !== undefined
        ? [`${item.waiting.run}:${item.waiting.number}`]
        : [],
    )
    .join(" ");

/**
 * Whether a card came or went a moment ago, or the window came back into sight, which can put a
 * button under the pointer of a person who is about to press something else. While the window is
 * out of sight, no moment passes.
 */
function useJustMoved(): boolean {
  const now = use(WaitingNow);
  const [read, setRead] = useState<string>();
  const shown = usePageShown();
  const inSight = shown ? now : undefined;
  const [before, setBefore] = useState(inSight);
  // Forgotten at each change, as the same requests can wait again within the second.
  if (before !== inSight) {
    setBefore(inSight);
    setRead(undefined);
  }
  useEffect(() => {
    const wait = inSight === undefined ? undefined : setTimeout(setRead, READ_MS, inSight);
    return () => clearTimeout(wait);
  }, [inSight]);
  return inSight === undefined || read !== inSight;
}

/**
 * Sends the person's one answer to a request that waits, and says when its buttons are off. A
 * request from outside ApplyCalm is no run's, so its answer goes to `outside`.
 */
export function useApprovalAnswer(
  { run, number, ask }: WaitingApproval,
  outside?: (given: Answer) => Promise<void>,
) {
  const answers = useRunActions()?.answerApproval;
  const inRun = answers && ((given: Answer) => answers({ run, number, ...given }));
  const send = outside ?? inRun;
  const [off, setOff] = useState(false);
  const pressed = useRef(false);
  const justMoved = useJustMoved();
  // One card of steps can follow another at once, so a second press must not refuse it unread. One
  // from outside can come at any moment, and its no holds.
  const noNo = (ask.kind === "steps" || outside !== undefined) && justMoved;
  const answer = (given: Answer) => {
    if (send === undefined || (given.allowed ? justMoved : noNo)) return;
    void pressOnce(pressed, setOff, () => send(given));
  };
  return { off, noYes: off || justMoved, noNo: off || noNo, answer };
}
