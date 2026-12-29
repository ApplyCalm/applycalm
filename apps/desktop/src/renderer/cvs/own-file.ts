// What the CVs page does with the file a person gave for a CV.
import type { OwnFileAdded } from "../../shared/cvs.ts";

/** What the page does with the person's own file of a CV. A preview page has none. */
export interface OwnFileActions {
  readonly choose: (cv: string, own: boolean) => Promise<void>;
  readonly add: (cv: string) => Promise<OwnFileAdded>;
  readonly show: (cv: string) => Promise<void>;
}

/** `saving` with each step that changes a CV made by `during`, which reads the CVs after it. */
export function readAfter(
  saving: OwnFileActions,
  during: <T>(step: () => Promise<T>, changes: true) => Promise<T>,
): OwnFileActions {
  return {
    choose: (cv, own) => during(() => saving.choose(cv, own), true),
    add: (cv) => during(() => saving.add(cv), true),
    show: saving.show,
  };
}
