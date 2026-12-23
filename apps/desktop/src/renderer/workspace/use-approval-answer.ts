import { createContext, use, useEffect, useRef, useState } from "react";
import type { WaitingApproval } from "../../shared/approvals.ts";
import type { ApprovalGiven } from "../../shared/approval-answer.ts";
import type { FeedItem } from "../preview/model.ts";
import { pressOnce } from "./choice-press.ts";
import { useRunActions } from "./run-actions.ts";

type Answer = Pick<ApprovalGiven, "allowed" | "answers">;

/** How long a yes is off once a request moved in, as long as Firefox waits in its own dialogs. */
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
 * Whether a card came or went a moment ago, which can put another card's button under the pointer
 * of a person who is about to press again.
 */
function useJustMoved(): boolean {
  const now = use(WaitingNow);
  const [read, setRead] = useState<string>();
  useEffect(() => {
    const wait = setTimeout(setRead, READ_MS, now);
    // Forgotten at each change, as the same requests can wait again within the second.
    return () => {
      clearTimeout(wait);
      setRead(undefined);
    };
  }, [now]);
  return read !== now;
}

/** Sends the person's one answer to a request that waits, and says when its buttons are off. */
export function useApprovalAnswer({ run, number }: WaitingApproval) {
  const send = useRunActions()?.answerApproval;
  const [off, setOff] = useState(false);
  const pressed = useRef(false);
  const justMoved = useJustMoved();
  const answer = (given: Answer) => {
    if (send === undefined || (given.allowed && justMoved)) return;
    void pressOnce(pressed, setOff, () => send({ run, number, ...given }));
  };
  return { off, noYes: off || justMoved, answer };
}
