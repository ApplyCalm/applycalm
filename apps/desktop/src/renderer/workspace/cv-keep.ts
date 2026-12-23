// The changes the person keeps on the tailored CV's card that waits, their comments on them, and the
// card's Approve CV and Send comments. A drawing has none, so its switches keep their own state.
// They are kept per application in the page (kept.ts), so the person finds them as they left them.
import { createContext, useContext, useMemo } from "react";
import { type CvComments, NO_COMMENTS, toSend } from "./cv-comments.ts";
import { keptStore, useKept } from "./kept.ts";

export interface CvKeep {
  /** Whether the person keeps the change at `index`, as they do until they drop it. */
  readonly kept: (index: number) => boolean;
  readonly keep: (index: number, kept: boolean) => void;
  /** Saves the CV with the changes kept. */
  readonly approve: () => void;
  readonly comments: CvComments;
  readonly comment: (by: (now: CvComments) => CvComments) => void;
  /** Whether the person wrote a comment they have not sent. */
  readonly commented: boolean;
  /** Asks the agent for its changes again, with the person's comments. */
  readonly send: () => void;
  /** Approval, or the send, still waits for its answer or the refreshed card. */
  readonly saving: boolean;
  readonly reload: (() => void) | undefined;
  /** The last Approve CV saved no PDF, or the last Send comments sent none. */
  readonly failure: "changed" | "save" | "send" | null;
}

export const CvKeepContext = createContext<CvKeep | undefined>(undefined);

export const useCvKeep = () => useContext(CvKeepContext);

interface Review {
  readonly offered: readonly number[];
  readonly revision: string | undefined;
  /** How many times the agent proposed changes. A new proposal's switches and comments start over. */
  readonly proposal: number;
}

interface Keeping {
  readonly dropped: ReadonlySet<number>;
  readonly comments: CvComments;
  readonly saving: boolean;
  readonly failure: "save" | "send" | Review | null;
}

const FRESH: Keeping = {
  dropped: new Set(),
  comments: NO_COMMENTS,
  saving: false,
  failure: null,
};

const keeps = keptStore(
  FRESH,
  ({ dropped, comments, saving, failure }) =>
    dropped.size + comments.drafts.size + comments.finished.size === 0 && !saving && !failure,
);

type Change = (by: (now: Keeping) => Keeping) => void;

/** The card's two actions for application `id`: Approve CV and Send comments. */
function actionsOf(id: string, review: Review, current: Keeping, change: Change) {
  const { offered, revision } = review;
  const run = async (
    failed: "save" | "send",
    act: (revision: string) => Promise<boolean>,
    done: Partial<Keeping> = {},
  ) => {
    change((now) => ({ ...now, saving: true, failure: null }));
    const ended = (failure: Keeping["failure"]) =>
      change((now) => ({ ...now, ...(failure ? {} : done), saving: false, failure }));
    if (!revision) return ended(review);
    try {
      ended((await act(revision)) ? null : review);
    } catch {
      ended(failed);
    }
  };
  const approve = () => {
    const kept = offered.filter((index) => !current.dropped.has(index));
    return run("save", (read) =>
      window.applycalm.approveCv({ application: id, kept, revision: read }),
    );
  };
  const send = () => {
    const comments = toSend(current.comments, offered);
    const dropped = offered.filter((index) => current.dropped.has(index));
    const ask = (read: string) =>
      window.applycalm.askCvChanges({ application: id, comments, dropped, revision: read });
    // The thread holds them once they are sent, so the card holds them no more.
    return run("send", ask, { comments: NO_COMMENTS });
  };
  return { approve, send };
}

/** What the card of application `id` keeps from the current review. */
export function useCvKeepOf(id: string, review: Review, reload: (() => void) | undefined): CvKeep {
  const [current, change] = useKept(keeps, `${id} ${review.proposal}`);
  return useMemo<CvKeep>(() => {
    const { approve, send } = actionsOf(id, review, current, change);
    const { failure } = current;
    return {
      kept: (index) => !current.dropped.has(index),
      keep: (index, kept) =>
        change((now) => {
          const dropped = new Set(now.dropped);
          if (kept) dropped.delete(index);
          else dropped.add(index);
          return { ...now, dropped };
        }),
      comments: current.comments,
      comment: (by) => change((now) => ({ ...now, comments: by(now.comments) })),
      commented: toSend(current.comments, review.offered).length > 0,
      approve: () => {
        void approve();
      },
      send: () => {
        void send();
      },
      // Only the rejected card must wait. A fresh read may show the same wording after an undo.
      saving: current.saving || failure === review,
      reload: failure === review ? reload : undefined,
      failure: failure !== null && typeof failure === "object" ? "changed" : failure,
    };
  }, [current, change, id, review, reload]);
}
