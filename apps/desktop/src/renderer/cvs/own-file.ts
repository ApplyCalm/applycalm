// What the CVs page does with the file a person gave for a CV.
import type { OwnFileAdded } from "../../shared/cvs.ts";
import { latestReads } from "../latest.ts";

/** What the page does with the person's own file of a CV. A preview page has none. */
export interface OwnFileActions {
  readonly choose: (cv: string, own: boolean) => Promise<void>;
  readonly add: (cv: string) => Promise<OwnFileAdded>;
  readonly show: (cv: string) => Promise<void>;
}

/**
 * `saving` with the CVs read again after each step, so the page shows what is saved. After two
 * quick steps `keep` gets the later read alone. A failed step is told to the person, over what was
 * there.
 */
export function thenRead<A>(
  saving: OwnFileActions,
  read: () => Promise<A>,
  keep: (value: A) => void,
): OwnFileActions {
  const reads = latestReads(keep);
  const after = async <T>(doing: Promise<T>): Promise<T> => {
    const answer = await doing;
    await reads.read(read);
    return answer;
  };
  return {
    choose: (cv, own) => after(saving.choose(cv, own)),
    add: (cv) => after(saving.add(cv)),
    show: saving.show,
  };
}
