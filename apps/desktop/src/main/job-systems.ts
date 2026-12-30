// The systems whose official public job feed the scout reads (ARCHITECTURE §6.4): Greenhouse's Job
// Board API, Lever's Postings API and Ashby's Job Postings API, from their public documentation as
// it stood on 2026-12-23. A feed is untrusted: each job is parsed on its own, and its address is
// built here from the employer's name on the system and the job's id.
import { addressToOpen } from "@applycalm/browser-engine/address";
import type { FoundJob, JobAt, JobSystem } from "@applycalm/core/followed-employers";
import { keyOf } from "@applycalm/core/job-standing";
import { Option, Schema } from "effect";
import { ashbyWords, leverWords } from "./listed-words.ts";
import { standsAt } from "./system-stand-in.ts";

/** An employer's place on a system, as its job list's address names it. */
export interface Board {
  readonly system: JobSystem;
  readonly board: string;
}

/** What a feed says of one job. Its own address only confirms whose job it is. */
interface Told {
  readonly job?: string;
  readonly title: string;
  readonly place: string | null | undefined;
  readonly address: string;
  /** What the list says of the job beside those, where it says more. */
  readonly words?: string;
  /** The system also shows the job on the employer's own site, so its address may be there. */
  readonly elsewhere?: boolean;
}

interface System {
  /** The hosts of the system's own pages, the one the app opens a job on first. */
  readonly hosts: readonly [string, ...string[]];
  readonly feed: (board: string) => string;
  /** The jobs of a feed, unread, or undefined when the answer is no feed. */
  readonly list: (answer: unknown) => readonly unknown[] | undefined;
  /** What one of them says, "hidden" for one the system keeps off its page, or undefined for an odd one. */
  readonly read: (job: unknown) => Told | "hidden" | undefined;
  /** What stands before a job's id in the path of its page. */
  readonly before: readonly string[];
}

const Jobs = Schema.Struct({ jobs: Schema.Array(Schema.Unknown) });
const jobsOf = (answer: unknown) =>
  Option.getOrUndefined(Schema.decodeUnknownOption(Jobs)(answer))?.jobs;

const Name = Schema.optionalKey(Schema.NullOr(Schema.String));

const GreenhouseJob = Schema.Struct({
  id: Schema.Int,
  internal_job_id: Schema.optionalKey(Schema.NullOr(Schema.Int)),
  title: Schema.String,
  location: Schema.optionalKey(Schema.NullOr(Schema.Struct({ name: Name }))),
  absolute_url: Schema.String,
});

const GREENHOUSE: System = {
  hosts: ["boards.greenhouse.io", "job-boards.greenhouse.io"],
  feed: (board) => `https://boards-api.greenhouse.io/v1/boards/${board}/jobs`,
  list: jobsOf,
  read: (job) => {
    const told = Option.getOrUndefined(Schema.decodeUnknownOption(GreenhouseJob)(job));
    if (told === undefined) return undefined;
    // Null is a prospect post, which takes a CV for no job in particular.
    if (told.internal_job_id === null) return "hidden";
    const { id, title, location, absolute_url: address } = told;
    return { job: String(id), title, place: location?.name, address, elsewhere: true };
  },
  before: ["jobs"],
};

const LeverJob = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  categories: Schema.optionalKey(Schema.NullOr(Schema.Struct({ location: Name }))),
  hostedUrl: Schema.String,
});

const leverAt = (host: string, api: string): System => ({
  hosts: [host],
  feed: (board) => `https://${api}/v0/postings/${board}?mode=json`,
  list: (answer) => (Array.isArray(answer) ? answer : undefined),
  read: (job) => {
    const told = Option.getOrUndefined(Schema.decodeUnknownOption(LeverJob)(job));
    if (told === undefined) return undefined;
    const { id, text: title, categories, hostedUrl: address } = told;
    return { job: id, title, place: categories?.location, address, words: leverWords(job) };
  },
  before: [],
});

const AshbyJob = Schema.Struct({
  title: Schema.String,
  location: Name,
  isListed: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
  jobUrl: Schema.String,
});

const ASHBY: System = {
  hosts: ["jobs.ashbyhq.com"],
  feed: (board) => `https://api.ashbyhq.com/posting-api/job-board/${board}`,
  list: jobsOf,
  read: (job) => {
    const told = Option.getOrUndefined(Schema.decodeUnknownOption(AshbyJob)(job));
    if (told === undefined) return undefined;
    if (told.isListed === false) return "hidden";
    const { title, location: place, jobUrl: address } = told;
    return { title, place, address, words: ashbyWords(job) };
  },
  before: [],
};

const SYSTEMS: Readonly<Record<JobSystem, System>> = {
  greenhouse: GREENHOUSE,
  lever: leverAt("jobs.lever.co", "api.lever.co"),
  "lever-eu": leverAt("jobs.eu.lever.co", "api.eu.lever.co"),
  ashby: ASHBY,
};

const SYSTEM_NAMES = ["greenhouse", "lever", "lever-eu", "ashby"] as const;

const JOB_ID = /^[\w-]{1,100}$/;
const LONGEST_NAME = 100;
// What no employer's name on a system holds, and what would lead a built address elsewhere.
const ODD_NAME = /[\p{Cc}\p{Bidi_Control}/\\?#%]|^\.+$/u;

function decoded(part: string): string | undefined {
  try {
    return decodeURIComponent(part);
  } catch {
    // An address with a broken escape names no employer.
    return undefined;
  }
}

/** The parts of the path of `url`, decoded, or undefined when one cannot be. */
function partsOf(url: URL): readonly string[] | undefined {
  const parts = url.pathname.split("/").filter((part) => part !== "");
  const read = parts.map(decoded).filter((part) => part !== undefined);
  return read.length === parts.length ? read : undefined;
}

/** The employer and the job an address of a system names, or undefined for any other address. */
function placeAt(address: string): (Board & { readonly job: string | undefined }) | undefined {
  const url = addressToOpen(address);
  const system = SYSTEM_NAMES.find((name) => SYSTEMS[name].hosts.includes(url?.host ?? ""));
  const parts = url === undefined ? undefined : partsOf(url);
  if (url === undefined || system === undefined || parts === undefined) return undefined;
  // Greenhouse's form inside an employer's own page names the employer after the question mark.
  const embedded = system === "greenhouse" && parts[0] === "embed";
  const board = (embedded ? url.searchParams.get("for") : parts[0]) ?? "";
  if (board === "" || board.length > LONGEST_NAME || ODD_NAME.test(board)) return undefined;
  const { before } = SYSTEMS[system];
  const leads = before.every((part, at) => parts[at + 1] === part);
  return { system, board, job: embedded || !leads ? undefined : parts[before.length + 1] };
}

/** The job whose page or form `address` is, on a system with a public feed. */
export function jobAt(address: string): JobAt | undefined {
  const { system, board, job } = placeAt(address) ?? {};
  if (system === undefined || board === undefined || job === undefined) return undefined;
  return JOB_ID.test(job) ? { system, board, job } : undefined;
}

/** Tells the one name a job has everywhere, by the address of its page or form on such a system. */
export function placeOn(standIn?: string): (address: string) => string | undefined {
  const stands = standsAt(standIn);
  return (address) => {
    const job = jobAt(stands.from(address));
    return job === undefined ? undefined : keyOf(job);
  };
}

/** The employer whose job list, job or form `address` is, on a system with a public feed. */
export function boardAt(address: string): Board | undefined {
  const place = placeAt(address);
  return place === undefined ? undefined : { system: place.system, board: place.board };
}

export const feedOf = ({ system, board }: Board): string =>
  SYSTEMS[system].feed(encodeURIComponent(board));

const jobPath = ({ system, board }: Board, job: string): string =>
  [board, ...SYSTEMS[system].before, job].map(encodeURIComponent).join("/");

/** The page of job `job` on its employer's own part of the system. */
export const jobPage = (board: Board, job: string): string =>
  `https://${SYSTEMS[board.system].hosts[0]}/${jobPath(board, job)}`;

/** Every address of the page of the job at `address`, as Greenhouse shows one on two hosts. */
export function pagesOf(address: string): readonly string[] {
  const at = jobAt(address);
  if (at === undefined) return [address];
  return [
    address,
    ...SYSTEMS[at.system].hosts.map((host) => `https://${host}/${jobPath(at, at.job)}`),
  ];
}

const LONGEST_WORDS = 200;
/** The most kept of what a list says of a job. Forty of them take three turns to read. */
const LONGEST_POSTING = 3000;

/** Words a feed gives, on one line, without marks that turn round or hide what stands beside. */
const plainWords = (text: string, longest = LONGEST_WORDS): string =>
  Array.from(text.replace(/[\p{Cc}\p{Bidi_Control}\s]+/gu, " ").trim())
    .slice(0, longest)
    .join("");

/** The job a feed told of, or undefined for one that is not on the employer's part of the system. */
function foundJob({ system, board }: Board, told: Told): FoundJob | undefined {
  const at = placeAt(told.address);
  const own = at?.system === system && at.board.toLowerCase() === board.toLowerCase();
  if (!own && (at !== undefined || told.elsewhere !== true)) return undefined;
  const job = told.job ?? at?.job;
  const title = plainWords(told.title);
  if (job === undefined || !JOB_ID.test(job) || title === "") return undefined;
  if (own && at.job !== job) return undefined;
  const words = plainWords(told.words ?? "", LONGEST_POSTING);
  return { job, title, place: plainWords(told.place ?? ""), ...(words === "" ? {} : { words }) };
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // An answer that is no JSON is no feed, which the caller says.
    return undefined;
  }
}

/** The most jobs a feed may hold. */
export const MOST_JOBS = 2000;

/**
 * The jobs in what the feed of `board` answered, each once, or "tooLong" when it holds too many,
 * with those its system hides and those that can't be read. Undefined when it is no feed: it is in
 * another shape, or holds jobs and none of them can be read or is the employer's own.
 */
export function jobsIn(board: Board, answer: string): readonly FoundJob[] | "tooLong" | undefined {
  const { list, read } = SYSTEMS[board.system];
  const all = list(parsed(answer));
  if (all === undefined) return undefined;
  if (all.length > MOST_JOBS) return "tooLong";
  const told = all.map(read).filter((job) => job !== undefined);
  if (all.length > 0 && told.length === 0) return undefined;
  const open = told.filter((job) => job !== "hidden");
  const jobs = open.map((job) => foundJob(board, job)).filter((job) => job !== undefined);
  if (open.length > 0 && jobs.length === 0) return undefined;
  return [...new Map(jobs.map((job) => [job.job, job])).values()];
}

/** The employer's name as its board writes it, with capitals when the board uses none. */
export function nameOf({ board }: Board): string {
  const words = board.replace(/[-_]+/g, " ").trim();
  if (words !== words.toLowerCase()) return words;
  return words.replace(/(^|\s)(\p{L})/gu, (start) => start.toUpperCase());
}
