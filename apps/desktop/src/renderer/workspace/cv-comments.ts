// The person's comments on the changes of the CV card that waits, each by the change's place, before
// they send them. A draft is open in its box; a comment is one they finished, as in T3 Code's
// DiffCommentAnnotation.

/** What the person asks of one change. */
export interface CvComment {
  readonly index: number;
  readonly text: string;
}

export interface CvComments {
  readonly drafts: ReadonlyMap<number, string>;
  readonly finished: ReadonlyMap<number, string>;
}

export const NO_COMMENTS: CvComments = { drafts: new Map(), finished: new Map() };

const without = (from: ReadonlyMap<number, string>, index: number) =>
  new Map([...from].filter(([at]) => at !== index));

/** Writes `text` in the box of the change at `index`, which opens it. */
export const drafted = (now: CvComments, index: number, text: string): CvComments => ({
  ...now,
  drafts: new Map([...now.drafts, [index, text]]),
});

/** Closes the box of the change at `index` and leaves its comment as it was. */
export const closed = (now: CvComments, index: number): CvComments => ({
  ...now,
  drafts: without(now.drafts, index),
});

/** Keeps what the box of the change at `index` holds as its comment. A blank box keeps none. */
export const finished = (now: CvComments, index: number): CvComments => {
  const text = now.drafts.get(index)?.trim() ?? "";
  const others = without(now.finished, index);
  return {
    drafts: without(now.drafts, index),
    finished: text === "" ? others : new Map([...others, [index, text]]),
  };
};

/** Deletes the comment on the change at `index`. */
export const deleted = (now: CvComments, index: number): CvComments => ({
  ...now,
  finished: without(now.finished, index),
});

/**
 * The comments to send, in the order of the changes the card offers. An open box counts as what it
 * holds, so words the person wrote and did not finish go too, and an emptied one sends none.
 */
export const toSend = (now: CvComments, offered: readonly number[]): CvComment[] =>
  offered.flatMap((index) => {
    const text = (now.drafts.get(index) ?? now.finished.get(index) ?? "").trim();
    return text === "" ? [] : [{ index, text }];
  });
