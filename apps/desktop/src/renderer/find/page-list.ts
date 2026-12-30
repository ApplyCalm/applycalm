// What the pages a web search listed say of a list (ARCHITECTURE §6.6). It all comes from saved
// facts.
import type { ListedPage, Look } from "../../shared/find-jobs.ts";
import { lookedAgain, roundOf, waitsIn } from "../../shared/look-round.ts";
import { newIn } from "./found-list.ts";

export { lookedAgain, roundOf };

/** Whether a list's last work compared new jobs of followed employers, with no page looked at. */
export const comparedTheirs = ({
  follows,
  stage,
  againOf,
  goesOn,
  searched,
}: Pick<Look, "follows" | "stage" | "againOf" | "goesOn" | "searched">): boolean =>
  follows && stage === "done" && againOf === null && goesOn === null && !searched;

/** Whether a look again came to its end with no page read, so its new jobs are of followed employers. */
export const readNone = (look: Pick<Look, "stage" | "againOf" | "pages">): boolean =>
  lookedAgain(look) && roundOf(look).read === 0;

/** The pages from before that wait for the person, where no card of a look says so. */
export const waitingIn = (look: Pick<Look, "stage" | "againOf" | "pages">): number =>
  lookedAgain(look)
    ? 0
    : look.pages.filter(
        // Nothing the person does here opens a site their organisation keeps the agent off.
        (page) => page.jobs !== null && page.trouble !== "keptOff" && waitsIn(page),
      ).length;

/**
 * Whether the pages stand over the list. A single one the person opened by themselves is the list's
 * own page, which its head names, unless something waits there.
 */
export const showsPages = (look: Pick<Look, "stage" | "againOf" | "pages">): boolean =>
  look.pages.length > 1 || look.pages.some(({ own }) => !own) || waitingIn(look) > 0;

/** Whether a page was read, so it can be looked at again. */
export const canLookAgain = ({ pages }: Pick<Look, "pages">): boolean =>
  pages.some(({ jobs }) => jobs !== null);

/** Whether its card says that nothing is new, and has the ways on. */
export function nothingNew(look: Pick<Look, "stage" | "againOf" | "pages" | "jobs">): boolean {
  const { read, whole } = roundOf(look);
  return lookedAgain(look) && read > 0 && whole && newIn(look).count === 0;
}

/** The page to read next. One that asks to sign in waits for the person, and the next one leads. */
export const nextPage = (pages: readonly ListedPage[]): ListedPage | undefined =>
  pages.find(({ jobs, signIn }) => jobs === null && !signIn);

export const unreadIn = (pages: readonly ListedPage[]): number =>
  pages.filter(({ jobs }) => jobs === null).length;

/** Whether a web search ended with no new page, which its notice says. */
export const searchEnded = ({ searched, stage }: Pick<Look, "searched" | "stage">): boolean =>
  searched && stage !== "done" && stage !== "searching";

/** Whether a row of the pages opens what the list was read from, so nothing else has to. */
export const rowsHavePage = (look: Pick<Look, "stage" | "againOf" | "pages">): boolean =>
  showsPages(look) && look.pages.some(({ last }) => last);

interface Gave {
  readonly title: string;
  readonly count: number;
}

type Read = Pick<Look, "pages" | "searched" | "found" | "againOf" | "stage" | "follows" | "goesOn">;

/** The new jobs of the listed page read last, or undefined when it gave none. */
export function gaveJobs(look: Read): Gave | undefined {
  const { pages, searched, found, againOf } = look;
  const last = showsPages(look) ? pages.find((page) => page.last) : undefined;
  // A look again says how many its pages gave together, and jobs of employers are from no page.
  if (last === undefined || searched || found === 0 || againOf !== null) return undefined;
  if (comparedTheirs(look)) return undefined;
  return { title: last.title, count: found };
}
