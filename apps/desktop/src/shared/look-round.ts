// What came of the last look again at a search, from saved facts (ARCHITECTURE §6.6).
import type { ListedPage, Look } from "./find-jobs.ts";

type Page = Pick<ListedPage, "signIn" | "trouble" | "goesOn" | "inLook">;

/** Whether a page waits for the person, as it asks for a password or could not be read. */
export const waitsIn = ({ signIn, trouble }: Pick<Page, "signIn" | "trouble">): boolean =>
  signIn || trouble !== null;

/** Whether a look again has to say how it ended, with no other work since. */
export const lookedAgain = ({ stage, againOf }: Pick<Look, "stage" | "againOf">): boolean =>
  stage === "done" && againOf !== null;

/** What came of the pages of the last look again. */
export function roundOf<P extends Page>({
  pages,
  againOf,
}: Pick<Look, "againOf"> & { readonly pages: readonly P[] }) {
  const met = pages.filter(({ inLook }) => inLook);
  const missed = met.filter(waitsIn);
  const read = met.filter((page) => !waitsIn(page));
  const over = read.filter(({ goesOn }) => ![null, "taken", "away"].includes(goesOn)).length;
  const remaining = Math.max(0, (againOf ?? 0) - missed.length - over);
  const isWhole = read.every(({ goesOn }) => goesOn === "seen" || goesOn === "end");
  return {
    missed,
    read: read.length,
    /** How many pages it did not come to the end of its work on. */
    remaining,
    /** Whether each page it read came to jobs from before, or to its end. */
    whole: isWhole && remaining === 0,
  };
}
