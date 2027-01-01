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
  sending,
} from "@applycalm/core/phone-side/cv-review";
import type { JobShown, OpenJob } from "@applycalm/core/phone-side/open-job";
import type { CvComments } from "../workspace/cv-comments.ts";
import type { CvKeep } from "../workspace/cv-keep.ts";
import { keptStore, useKept } from "../workspace/kept.ts";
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

interface Drawn extends Card {
  readonly boxes: { readonly drafts: Drafts; readonly write: (drafts: Drafts) => void };
}

export function cvKeepOf({ application, changes, shown, open, boxes }: Drawn): CvKeep {
  const { review } = shown;
  const comments = { drafts: boxes.drafts, finished: review.comments };
  // An open box counts as what it holds, as on this computer's own card.
  const all = [...boxes.drafts].reduce(
    (now, [index, text]) => commenting(now, index, text.trim() === "" ? undefined : text),
    review,
  );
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
    commented: commentsIn(changes, all).length > 0,
    approve: () => void open.press(approval(application, changes, review)),
    send: () => {
      open.set(all);
      boxes.write(NONE);
      void open.press(commentsPress(application, changes, all));
    },
    saving: shown.sending !== undefined,
    away: shown.old,
    reload: undefined,
    failure: null,
  };
}

/** The same, with the open boxes kept for as long as that computer's proposal waits. */
export function useOtherCvKeep(card: Card): CvKeep {
  const { application, changes } = card;
  const proposal = changes.proposal ?? changes.revision;
  const [drafts, change] = useKept(openBoxes, `${otherJobRoute(application)}/cv ${proposal}`);
  return cvKeepOf({ ...card, boxes: { drafts, write: (next) => change(() => next) } });
}
