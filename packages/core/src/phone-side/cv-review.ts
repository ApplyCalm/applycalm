// What the person sets on the card of the CV's changes before they send it: which changes they
// keep, which file goes and their comments. The rules are those of the desktop's card
// (renderer/workspace/cv-keep.ts), so a CV goes out the same from either.
import type { PhoneJob } from "../phone-link/job.ts";
import { type Commented, isIn, type Press } from "./press.ts";

/** The longest comment on one change the computer takes (the desktop's shared/cv-ask.ts). */
export const COMMENT_MAX = 500;

export type CvChanges = NonNullable<PhoneJob["cvChanges"]>;
export type ChangedLine = CvChanges["sections"][number]["lines"][number];

interface Comment {
  readonly index: number;
  readonly text: string;
}

export interface Review {
  /** The switches the person moved, each by its change. The others stand as the computer keeps them. */
  readonly moved: ReadonlyMap<number, boolean>;
  /** The file they picked, if they picked one. */
  readonly own: boolean | undefined;
  /** Every switch as it stood before their own file turned all of them off, for the way back. */
  readonly before: ReadonlyMap<number, boolean> | undefined;
  /** What they wrote on a change, by the change. Its field is open while it is here. */
  readonly comments: ReadonlyMap<number, string>;
  /** The comments sent from this screen, shown until the agent proposes others. */
  readonly sent: readonly Comment[];
}

export const NEW_REVIEW: Review = {
  moved: new Map(),
  own: undefined,
  before: undefined,
  comments: new Map(),
  sent: [],
};

/** The places of the changes the card offers. A line moved shows twice, as one change. */
export const offeredIn = ({ sections }: CvChanges): number[] => [
  ...new Set(sections.flatMap(({ lines }) => lines.map(({ change }) => change.index))),
];

export const isKept = ({ off }: CvChanges, { moved }: Review, index: number): boolean =>
  moved.get(index) ?? !off.includes(index);

const keptIn = (changes: CvChanges, review: Review) =>
  offeredIn(changes).filter((index) => isKept(changes, review, index));

const droppedIn = (changes: CvChanges, review: Review) =>
  offeredIn(changes).filter((index) => !isKept(changes, review, index));

/** Whether the person's own file goes. It has none of the changes, so one kept sends the PDF. */
export const ownGoes = (changes: CvChanges, review: Review): boolean =>
  changes.original !== undefined &&
  keptIn(changes, review).length === 0 &&
  (review.own ?? changes.original.goes);

/** The person keeps the change at `index`, or turns it off. */
export const keeping = (review: Review, index: number, kept: boolean): Review => ({
  ...review,
  moved: new Map([...review.moved, [index, kept]]),
  before: undefined,
});

/** Sends the person's own file with every change off, or ApplyCalm's PDF with them as they were. */
export function sending(changes: CvChanges, review: Review, own: boolean): Review {
  const { moved, before } = review;
  if (!own) return { ...review, own, moved: before ?? moved, before: undefined };
  const offered = offeredIn(changes);
  const now = new Map(offered.map((index) => [index, isKept(changes, review, index)]));
  const off = new Map(offered.map((index) => [index, false]));
  return { ...review, own, moved: off, before: before ?? now };
}

/** Writes `text` on the change at `index`, whose field opens with it, or closes it for undefined. */
export function commenting(review: Review, index: number, text: string | undefined): Review {
  const others = [...review.comments].filter(([at]) => at !== index);
  const comments = text === undefined ? others : [...others, [index, text] as const];
  return { ...review, comments: new Map(comments) };
}

/** The comments to send, in the order the card shows the changes. A blank one is none. */
export const commentsIn = (changes: CvChanges, { comments }: Review) =>
  offeredIn(changes).flatMap((index) => {
    const text = comments.get(index)?.trim() ?? "";
    return text === "" ? [] : [{ index, text }];
  });

/** The review once the computer has the comments and switches sent. What the person changed since then is still to send, and
 * the file they picked stays, with the way back from it. */
export function taken(review: Review, { comments, dropped }: Commented): Review {
  const left = [...review.comments].filter(
    ([index, text]) => text.trim() !== "" && !isIn(comments, { index, text: text.trim() }),
  );
  const moved = [...review.moved].filter(([index, kept]) => kept === dropped.includes(index));
  const earlier = review.sent.filter((one) => !comments.some(({ index }) => index === one.index));
  return {
    ...review,
    comments: new Map(left),
    moved: new Map(moved),
    sent: [...earlier, ...comments],
  };
}

type Of<Name extends Press["name"]> = Extract<Press, { readonly name: Name }>;

/** Approve CV as the card stands. It names all that it approves. */
export const approval = (application: string, changes: CvChanges, review: Review) =>
  ({
    name: "approveCv",
    input: {
      application,
      revision: changes.revision,
      kept: keptIn(changes, review),
      own: ownGoes(changes, review),
    },
  }) satisfies Of<"approveCv">;

type Approved = ReturnType<typeof approval>["input"];

/** Whether the approval `now` sends the PDF that `before` did. A switch and the file can move on
 * the computer too, which leaves the revision as it is. */
export const sendsSame = (before: Approved, now: Approved): boolean =>
  before.revision === now.revision &&
  before.own === now.own &&
  before.kept.join() === now.kept.join();

/** Send comments, with the changes that are off. */
export const commentsPress = (application: string, changes: CvChanges, review: Review) =>
  ({
    name: "askCvChanges",
    input: {
      application,
      revision: changes.revision,
      comments: commentsIn(changes, review),
      dropped: droppedIn(changes, review),
    },
  }) satisfies Of<"askCvChanges">;

/**
 * Tells the computer the switches, once it has comments of the person's that no agent has answered:
 * the next try sends both. Before that an approval or the comments name them.
 */
export const switchesPress = (application: string, changes: CvChanges, review: Review) =>
  ({
    name: "keepCvSwitches",
    input: { application, revision: changes.revision, dropped: droppedIn(changes, review) },
  }) satisfies Of<"keepCvSwitches">;

/** Which proposal of the agent's a review is of. Its switches and comments stay while the CV under
 * them changes. A computer from before this counts none. */
const proposalOf = (changes: CvChanges | null | undefined) =>
  changes?.proposal ?? changes?.revision;

export const sameProposal = (before: CvChanges | null | undefined, now: CvChanges | null) =>
  proposalOf(before) === proposalOf(now);

/** One change with its lines, which a move has two of. */
export interface Changed {
  readonly index: number;
  readonly sources: readonly string[];
  readonly lines: readonly ChangedLine[];
}

/** The changes under one heading, each once. */
export const changesUnder = ({ lines }: CvChanges["sections"][number]): Changed[] =>
  [...new Set(lines.map(({ change }) => change.index))].map((index) => {
    const own = lines.filter(({ change }) => change.index === index);
    return { index, lines: own, sources: own[0]?.change.sources ?? [] };
  });
