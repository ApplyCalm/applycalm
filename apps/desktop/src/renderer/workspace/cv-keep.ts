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
  /** Whether the person's own file goes, which has none of the changes. */
  readonly own: boolean;
  /** Sends the person's own file, with every change turned off, or ApplyCalm's PDF, with them back. */
  readonly sendOwn: (own: boolean) => void;
  /** Saves the CV with the changes kept. */
  readonly approve: () => void;
  /** Whether a tailoring turn can answer comments now, without which the card takes none. */
  readonly takesComments: boolean;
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
  /** Which proposal the changes are (cv-ask.ts). A new one's switches and comments start over. */
  readonly proposal: number;
  /** The changes the app keeps as off (core's page-waits.ts). */
  readonly off: readonly number[] | undefined;
  readonly takesComments: boolean;
  /** Whether the person's own file goes while no change is kept, or undefined without one. */
  readonly ownGoes: boolean | undefined;
}

interface Keeping {
  /** The switches the person moved, each by its change's place. The others stand as the app keeps them. */
  readonly moved: ReadonlyMap<number, boolean>;
  /** The file the person chose on the card, if they chose one. */
  readonly own: boolean | undefined;
  /** The switches as they stood before that choice turned them all off, for the way back. */
  readonly before: ReadonlyMap<number, boolean> | undefined;
  readonly comments: CvComments;
  readonly saving: boolean;
  readonly failure: "save" | "send" | Review | null;
}

const FRESH: Keeping = {
  moved: new Map(),
  own: undefined,
  before: undefined,
  comments: NO_COMMENTS,
  saving: false,
  failure: null,
};

const keeps = keptStore(
  FRESH,
  ({ moved, own, comments, saving, failure }) =>
    moved.size + comments.drafts.size + comments.finished.size === 0 &&
    own === undefined &&
    !saving &&
    !failure,
);

type Change = (by: (now: Keeping) => Keeping) => void;

/** Whether the change at `index` is on: as the person moved its switch, or else as the app keeps it. */
export const isKept = (
  { off }: { readonly off?: readonly number[] | undefined },
  { moved }: Pick<Keeping, "moved">,
  index: number,
): boolean => moved.get(index) ?? off?.includes(index) !== true;

const droppedIn = (review: Review, now: Pick<Keeping, "moved">): number[] =>
  review.offered.filter((index) => !isKept(review, now, index));

/** Whether the person's own file goes. It has none of the changes, so one kept sends the PDF. */
const ownGoes = (review: Review, now: Pick<Keeping, "moved" | "own">): boolean =>
  review.ownGoes !== undefined &&
  droppedIn(review, now).length === review.offered.length &&
  (now.own ?? review.ownGoes);

/** The switches once the person's own file goes, all off, or once ApplyCalm's PDF does, as before. */
const switchesFor = (review: Review, { moved, before }: Keeping, own: boolean) =>
  own
    ? { moved: new Map(review.offered.map((index) => [index, false])), before: before ?? moved }
    : { moved: before ?? moved, before: undefined };

/** The card's two actions for application `id`: Approve CV and Send comments. */
function actionsOf(id: string, review: Review, current: Keeping, change: Change) {
  const { offered, revision } = review;
  const run = async (
    failed: "save" | "send",
    act: (revision: string) => Promise<boolean>,
    done: Partial<Keeping> = {},
  ) => {
    change((now) => ({ ...now, saving: true, failure: null }));
    const ended = (failure: Keeping["failure"]) => {
      change((now) => ({ ...now, ...(failure ? {} : done), saving: false, failure }));
      return failure === null;
    };
    if (!revision) return ended(review);
    try {
      return ended((await act(revision)) ? null : review);
    } catch {
      return ended(failed);
    }
  };
  const approve = () => {
    const kept = offered.filter((index) => isKept(review, current, index));
    return run("save", (read) =>
      window.applycalm.approveCv({
        application: id,
        kept,
        revision: read,
        own: ownGoes(review, current),
      }),
    );
  };
  const send = () => {
    const comments = toSend(current.comments, offered);
    const dropped = droppedIn(review, current);
    const ask = (read: string) =>
      window.applycalm.askCvChanges({ application: id, comments, dropped, revision: read });
    // The thread holds them once they are sent, so the card holds them no more.
    return run("send", ask, { comments: NO_COMMENTS });
  };
  return { approve, send };
}

const keyOf = (id: string, proposal: number) => `${id} ${proposal}`;

/** The switches the person moved on the card of application `id`, for its proposal `proposal`. */
export const useMoved = (id: string, proposal: number): Keeping["moved"] =>
  useKept(keeps, keyOf(id, proposal))[0].moved;

/** What the card of application `id` keeps from the current review. `approved` hears of a CV saved. */
export function useCvKeepOf(
  id: string,
  review: Review,
  reload: (() => void) | undefined,
  approved?: () => void,
): CvKeep {
  const [current, change] = useKept(keeps, keyOf(id, review.proposal));
  return useMemo<CvKeep>(() => {
    const { approve, send } = actionsOf(id, review, current, change);
    const { failure } = current;
    const move = (by: (now: Keeping) => Pick<Keeping, "moved"> & Partial<Keeping>) => {
      const { moved } = by(current);
      change((now) => ({ ...now, ...by(now) }));
      // The next try on comments already sent reads the switches, and changes from a copy keep theirs.
      // The page may not know of either yet, and without them the app keeps nothing.
      const dropped = droppedIn(review, { moved });
      void window.applycalm.keepCvSwitches({ application: id, dropped });
    };
    return {
      kept: (index) => isKept(review, current, index),
      keep: (index, kept) =>
        move(({ moved }) => ({ moved: new Map([...moved, [index, kept]]), before: undefined })),
      own: ownGoes(review, current),
      sendOwn: (own) => move((now) => ({ own, ...switchesFor(review, now, own) })),
      takesComments: review.takesComments,
      comments: current.comments,
      comment: (by) => change((now) => ({ ...now, comments: by(now.comments) })),
      commented: review.takesComments && toSend(current.comments, review.offered).length > 0,
      approve: () => {
        void approve().then((saved) => (saved ? approved?.() : undefined));
      },
      send: () => {
        void send();
      },
      // Only the rejected card must wait. A fresh read may show the same wording after an undo.
      saving: current.saving || failure === review,
      reload: failure === review ? reload : undefined,
      failure: failure !== null && typeof failure === "object" ? "changed" : failure,
    };
  }, [current, change, id, review, reload, approved]);
}
