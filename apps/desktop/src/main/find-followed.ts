// The new jobs of followed employers, put through the two turns of a look (ARCHITECTURE §6.6). The
// app has them from the employers' public lists, so no page is opened, and each stands in the list
// whether or not the AI names it.
import {
  beginFollowed,
  countMore,
  ensureFollowedLook,
  keepFacts,
} from "@applycalm/core/followed-looks";
import { keepJobs } from "@applycalm/core/found-jobs";
import { lookOf, type ReadJob, toJudge } from "@applycalm/core/job-looks";
import type { LookHere, LookStarted } from "../shared/find-jobs.ts";
import type { FindFlowOptions } from "./find-flow.ts";
import { refused } from "./find-here.ts";
import { type Asks, endOf, newAsks, type Rest } from "./find-steps.ts";
import { type ListText, readingTurn } from "./find-turns.ts";
import { followedJobs } from "./followed-jobs.ts";
import { stillShown } from "./stand-in.ts";

/** About as much as one turn is given of a page (listed-page.ts). */
const TEXT_MAX = 60_000;

/** `jobs` as the agent reads a list, each with the number of its link. */
export function listTextOf(jobs: readonly ReadJob[]): ListText {
  const at = (link: number) => jobs[link - 1];
  return {
    text: jobs
      .map(({ words }, index) => `- [${String(index + 1)}] ${words.replaceAll("\n", "\n  ")}`)
      .join("\n"),
    cut: false,
    address: (link) => at(link)?.address,
    wordsOf: (links) =>
      new Map(
        links.flatMap((link) => {
          const words = at(link)?.words;
          return words === undefined ? [] : [[link, words] as const];
        }),
      ),
  };
}

/** `jobs` in parts that one turn can read. */
export function inParts(
  jobs: readonly ReadJob[],
  most = TEXT_MAX,
): readonly (readonly ReadJob[])[] {
  const parts: ReadJob[][] = [];
  let room = 0;
  for (const job of jobs) {
    // The number, the dash and the lines' indents.
    const size = job.words.length + 20;
    const part = parts.at(-1);
    if (part === undefined || size > room) {
      parts.push([job]);
      room = most - size;
    } else {
      part.push(job);
      room -= size;
    }
  }
  return parts;
}

type Options = Omit<FindFlowOptions, "page">;

/** What the AI is told the jobs are from. The person may give their list a name of their own. */
const TITLE = "New jobs from the public lists of employers";

/**
 * Has the AI read what each of `jobs` says that is a row of its own and still open in the list, and
 * then compares them. One that joined a row, or that they refused or applied to, needs no reading.
 */
function comparesJobs(
  options: Options,
  search: number,
  { jobs, asks }: { readonly jobs: readonly ReadJob[]; readonly asks: Asks },
  judges: Rest,
): Rest {
  const { workspace, changed } = options;
  const reads =
    (parts: readonly (readonly ReadJob[])[]): Rest =>
    async (how) => {
      const [part, ...rest] = parts;
      const [first] = part ?? [];
      if (part === undefined || first === undefined) return judges(how);
      const look = await workspace(lookOf(search));
      const list = { address: first.address, title: TITLE, page: listTextOf(part) };
      const turned = await readingTurn(options, list, look, how);
      // They are in the list without its answer, and the comparison reads their words too.
      if (turned.kind === "nothing") return reads(rest)(how);
      if (turned.kind !== "found") return endOf(turned, { rest: reads(parts), stage: "judging" });
      const { jobs: read, questions } = turned.found;
      const kept = { jobs: read, questions, most: asks.left };
      asks.left -= await workspace(keepFacts(search, kept));
      changed();
      return reads(rest)(how);
    };
  return async (how) => {
    const rows = (await workspace(lookOf(search))).jobs;
    const isOpen = ({ address }: ReadJob) =>
      rows.some((row) => row.address === address && !row.no && row.application === null);
    return reads(inParts(jobs.filter(isOpen)))(how);
  };
}

type Followed = NonNullable<LookHere["followed"]>;
type Begins = { readonly kind: "begins"; readonly search: number; readonly rest: Rest };

/** The new jobs of the employers the person chose, unless the AI is another than they were told. */
async function chosen(options: Options, { employers, to }: Followed) {
  if (!stillShown(options.agentOf(undefined), to)) return refused("agentChanged");
  const { toCompare } = followedJobs(options.workspace, options.standIn);
  return { jobs: await toCompare(employers.map(Number)) };
}

/**
 * The jobs of the list that nobody judged yet and that are none of `jobs`. A comparison that stopped
 * left them, for employers and an AI this press may not name, and the list has a press for them.
 */
async function leftBefore({ workspace }: Options, search: number, jobs: readonly ReadJob[]) {
  const named = new Set(jobs.map(({ address }) => address));
  const others = (await workspace(toJudge(search))).filter(
    ({ address, places }) =>
      ![address, ...places.map((place) => place.address)].some((at) => named.has(at)),
  );
  return new Set(others.map(({ id }) => id));
}

/** Puts them in their list, and gives what is left to do from there on. */
export async function beginsFollowed(
  options: Options,
  { wishes, followed }: { readonly wishes: readonly string[]; readonly followed: Followed },
  judgesIn: (search: number, left: ReadonlySet<number>) => Rest,
): Promise<LookStarted | Begins> {
  const { workspace } = options;
  const chose = await chosen(options, followed);
  if ("kind" in chose) return chose;
  if (chose.jobs.length === 0) return refused("nothingNew");
  const search = await workspace(ensureFollowedLook(followed.name, wishes));
  const found = await workspace(beginFollowed(search, chose.jobs));
  options.followedChanged();
  const left = await leftBefore(options, search, chose.jobs);
  const compares = comparesJobs(
    options,
    search,
    { jobs: chose.jobs, asks: newAsks() },
    judgesIn(search, left),
  );
  const rest: Rest = async (how) => {
    const ended = await compares(how);
    return found === 0 && ended.stage === "done" ? { stage: "done", problem: "nothingNew" } : ended;
  };
  return { kind: "begins", search, rest };
}

/** What a look again at pages compares at its end, and whether jobs of followed employers are in it. */
export interface Joined {
  readonly judges: Rest;
  readonly joins: boolean;
  /** What the press may still ask, of its pages and of those jobs. */
  readonly asks: Asks;
}

/**
 * Has the comparison also take the new jobs of the employers `ask` names, if it names any. They come
 * into the list as it begins, after its pages. So whatever comes of those, the person's one yes compares
 * them once, and until then they wait where they did.
 */
export async function joinsFollowed(
  options: Options,
  { search: id, followed }: LookHere,
  judgesBut: (left: ReadonlySet<number>) => Rest,
): Promise<LookStarted | Joined> {
  const { workspace, changed, followedChanged } = options;
  const search = Number(id);
  const asks = newAsks();
  if (!(await workspace(lookOf(search))).follows) {
    if (followed === undefined) return { judges: judgesBut(new Set()), joins: false, asks };
    throw new Error("Jobs of followed employers go into their own list alone");
  }
  const chose = followed === undefined ? { jobs: [] } : await chosen(options, followed);
  if ("kind" in chose) return chose;
  const judges = judgesBut(await leftBefore(options, search, chose.jobs));
  if (chose.jobs.length === 0) return { judges, joins: false, asks };
  return {
    joins: true,
    asks,
    judges: async (how) => {
      // One that a page gave meanwhile has what the page said, and was read there.
      const { notYet } = followedJobs(workspace, options.standIn);
      const jobs = await notYet(chose.jobs);
      await workspace(countMore(search, await workspace(keepJobs(search, jobs))));
      changed();
      followedChanged();
      return comparesJobs(options, search, { jobs, asks }, judges)(how);
    },
  };
}
