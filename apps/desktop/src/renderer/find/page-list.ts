// What the pages a web search listed say of a list (ARCHITECTURE §6.6). It all comes from saved
// facts.
import type { ListedPage, Look } from "../../shared/find-jobs.ts";

/** The page to read next. One that asks to sign in waits for the person, and the next one leads. */
export const nextPage = (pages: readonly ListedPage[]): ListedPage | undefined =>
  pages.find(({ jobs, signIn }) => jobs === null && !signIn);

export const unreadIn = (pages: readonly ListedPage[]): number =>
  pages.filter(({ jobs }) => jobs === null).length;

/** Whether a web search ended with no new page, which its notice says. */
export const searchEnded = ({ searched, stage }: Pick<Look, "searched" | "stage">): boolean =>
  searched && stage !== "done" && stage !== "searching";

/** Whether a row of the pages opens what the list was read from, so nothing else has to. */
export const rowsHavePage = ({ pages, searched }: Pick<Look, "pages" | "searched">): boolean =>
  pages.length > 0 && (searched || pages.some(({ last }) => last));

interface Gave {
  readonly title: string;
  readonly count: number;
  /** The new jobs, and none where every job of the list is new. */
  readonly jobs: ReadonlySet<string>;
}

type Read = Pick<Look, "pages" | "searched" | "found"> & {
  readonly jobs: readonly Pick<Look["jobs"][number], "id">[];
};

/** The new jobs of the listed page read last, or undefined when it gave none. */
export function gaveJobs({ pages, searched, found, jobs }: Read): Gave | undefined {
  const last = pages.find((page) => page.last);
  if (last === undefined || searched || found === 0) return undefined;
  // A job keeps its id as it is read again, so the new ones have the highest.
  const newest = jobs.map(({ id }) => id).toSorted((one, other) => Number(other) - Number(one));
  const all = found >= jobs.length;
  return { title: last.title, count: found, jobs: new Set(all ? [] : newest.slice(0, found)) };
}
