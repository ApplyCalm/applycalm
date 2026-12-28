// What the pages a web search listed say of a list (ARCHITECTURE §6.6). It all comes from saved
// facts.
import type { ListedPage, Look } from "../../shared/find-jobs.ts";
import { newIn } from "./found-list.ts";

/**
 * The pages to show over the list. A single one the person opened by themselves is the list's own
 * page, which its head names.
 */
export const pagesShown = (pages: readonly ListedPage[]): readonly ListedPage[] =>
  pages.length === 1 && pages.every(({ own }) => own) ? [] : pages;

/** Whether a page was read, so it can be looked at again. */
export const canLookAgain = ({ pages }: Pick<Look, "pages">): boolean =>
  pages.some(({ jobs }) => jobs !== null);

/** Whether a look again has to say how it ended, with no other work since. */
export const lookedAgain = ({ stage, againOf }: Pick<Look, "stage" | "againOf">): boolean =>
  stage === "done" && againOf !== null;

/** Whether its card says that nothing is new, and has the ways on. */
export const nothingNew = (look: Pick<Look, "stage" | "againOf" | "problem" | "jobs">): boolean =>
  lookedAgain(look) && look.problem === "nothingNew" && newIn(look).count === 0;

/** The pages the last look again could not read. */
export const missedIn = (pages: readonly ListedPage[]): number =>
  pages.filter(({ jobs, signIn, trouble }) => jobs !== null && (signIn || trouble !== null)).length;

/** The page to read next. One that asks to sign in waits for the person, and the next one leads. */
export const nextPage = (pages: readonly ListedPage[]): ListedPage | undefined =>
  pages.find(({ jobs, signIn }) => jobs === null && !signIn);

export const unreadIn = (pages: readonly ListedPage[]): number =>
  pages.filter(({ jobs }) => jobs === null).length;

/** Whether a web search ended with no new page, which its notice says. */
export const searchEnded = ({ searched, stage }: Pick<Look, "searched" | "stage">): boolean =>
  searched && stage !== "done" && stage !== "searching";

/** Whether a row of the pages opens what the list was read from, so nothing else has to. */
export const rowsHavePage = (pages: readonly ListedPage[]): boolean =>
  pagesShown(pages).some(({ last }) => last);

interface Gave {
  readonly title: string;
  readonly count: number;
}

type Read = Pick<Look, "pages" | "searched" | "found" | "againOf">;

/** The new jobs of the listed page read last, or undefined when it gave none. */
export function gaveJobs({ pages, searched, found, againOf }: Read): Gave | undefined {
  const last = pagesShown(pages).find((page) => page.last);
  // A look again says how many its pages gave together.
  if (last === undefined || searched || found === 0 || againOf !== null) return undefined;
  return { title: last.title, count: found };
}
