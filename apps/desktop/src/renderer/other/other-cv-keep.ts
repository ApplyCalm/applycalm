// What the switches, the comments and the buttons of a CV's card do for an application of another
// computer. What the person set is held by the application (open-job.ts), which knows what that
// computer has of it. Only an open comment box is the page's own.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import {
  approval,
  commenting,
  commentsIn,
  commentsPress,
  isKept,
  keeping,
  ownGoes,
  type Review,
  sending,
} from "@applycalm/core/phone-side/cv-review";
import type { JobShown, OpenJob } from "@applycalm/core/phone-side/open-job";
import type { CvComments } from "../workspace/cv-comments.ts";
import type { CvKeep } from "../workspace/cv-keep.ts";
import { keptStore, useKept } from "../workspace/kept.ts";
import { underWay } from "./held.ts";
import { otherJobRoute } from "./other-route.ts";

type Drafts = CvComments["drafts"];
type CvChanges = NonNullable<PhoneJob["cvChanges"]>;
const NONE: Drafts = new Map();
const openBoxes = keptStore(NONE, (drafts) => drafts.size === 0);

interface Card {
  readonly application: string;
  readonly changes: CvChanges;
  readonly shown: Pick<JobShown, "review" | "old" | "sending">;
  readonly open: OpenJob;
}

/** What the person set, with each open box as what it holds, as on this computer's own card. */
const withBoxes = (review: Review, drafts: Drafts): Review =>
  [...drafts].reduce(
    (now, [index, text]) => commenting(now, index, text.trim() === "" ? undefined : text),
    review,
  );

/** Whether the person wrote a comment they have not sent, in a box that is open or closed. */
export const unsentIn = (changes: CvChanges, review: Review, drafts: Drafts): boolean =>
  commentsIn(changes, withBoxes(review, drafts)).length > 0;

interface Drawn extends Card {
  readonly boxes: { readonly drafts: Drafts; readonly write: (drafts: Drafts) => void };
}

export function cvKeepOf({ application, changes, shown, open, boxes }: Drawn): CvKeep {
  const { review } = shown;
  const comments = { drafts: boxes.drafts, finished: review.comments };
  const all = withBoxes(review, boxes.drafts);
  return {
    kept: (index) => isKept(changes, review, index),
    keep: (index, kept) => open.move(keeping(review, index, kept)),
    own: ownGoes(changes, review),
    sendOwn: (own) => open.move(sending(changes, review, own)),
    takesComments: true,
    comments,
    comment: (by) => {
      const { drafts, finished } = by(comments);
      boxes.write(drafts);
      if (finished !== review.comments) open.set({ ...review, comments: finished });
    },
    commented: unsentIn(changes, review, boxes.drafts),
    approve: () => void open.press(approval(application, changes, review)),
    send: () => {
      open.set(all);
      boxes.write(NONE);
      void open.press(commentsPress(application, changes, all));
    },
    saving: underWay(shown),
    away: shown.old,
    reload: undefined,
    failure: null,
  };
}

/** The open boxes of a card, kept for as long as that computer's proposal waits. */
const useBoxes = (application: string, changes: CvChanges | null) =>
  useKept(
    openBoxes,
    `${otherJobRoute(application)}/cv ${changes?.proposal ?? changes?.revision ?? "none"}`,
  );

/** Whether a comment on the CV's card of `job` waits for Send comments. */
export function useUnsent({ application, cvChanges }: PhoneJob, review: Review): boolean {
  const [drafts] = useBoxes(application, cvChanges);
  return cvChanges !== null && unsentIn(cvChanges, review, drafts);
}

/** What the card does on its page. */
export function useOtherCvKeep(card: Card): CvKeep {
  const [drafts, change] = useBoxes(card.application, card.changes);
  return cvKeepOf({ ...card, boxes: { drafts, write: (next) => change(() => next) } });
}
