// What an act answers when its page tried to send a form meanwhile: the form is the person's
// (ARCHITECTURE §4.4).

export interface PagePosted {
  readonly handoff: "button_needs_human";
  readonly pagePosted: true;
  /** The page does not show the answer the act was to give, or leaves before it can be read. */
  readonly kept?: false;
  /** The box the agent typed in shows another text, or can't be read (shows-typed.ts). */
  readonly rewritten?: true;
}

const PAGE_POSTED: PagePosted = { handoff: "button_needs_human", pagePosted: true };

/** The answer of an act that `went` well, or of one that did not when that is undefined. */
export function postedAnswer(went: { readonly rewritten?: true } | undefined): PagePosted {
  if (went === undefined) return { ...PAGE_POSTED, kept: false };
  return went.rewritten === true ? { ...PAGE_POSTED, rewritten: true } : PAGE_POSTED;
}
