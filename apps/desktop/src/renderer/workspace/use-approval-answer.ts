import { useRef, useState } from "react";
import type { WaitingApproval } from "../../shared/approvals.ts";
import type { ApprovalGiven } from "../../shared/approval-answer.ts";
import { pressOnce } from "./choice-press.ts";
import { useRunActions } from "./run-actions.ts";

type Answer = Pick<ApprovalGiven, "allowed" | "answers">;

/** Sends the person's one answer to a request that waits, and says when its buttons are off. */
export function useApprovalAnswer({ run, number }: WaitingApproval) {
  const send = useRunActions()?.answerApproval;
  const [off, setOff] = useState(false);
  const pressed = useRef(false);
  const answer = (given: Answer) => {
    if (send === undefined) return;
    void pressOnce(pressed, setOff, () => send({ run, number, ...given }));
  };
  return { off, answer };
}
