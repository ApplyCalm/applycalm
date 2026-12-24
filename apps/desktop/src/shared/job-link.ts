// The "Open in ApplyCalm" link: applycalm-job://new?address=<a job's address>. Any web page can
// send one, so a link holds one web address for the box of a new application or it is refused.
import { Option, Schema } from "effect";
import { SENT_MAX, sentJob } from "./sent-job.ts";

/**
 * The scheme the system hands to the app. The app's own pages have another, `applycalm`, which no
 * system knows, so no link from outside can name one of them.
 */
export const LINK_SCHEME = "applycalm-job";

const START = `${LINK_SCHEME}://new?address=`;

// Each character of an address takes three at most once it is written inside a link.
const LINK_MAX = START.length + 3 * SENT_MAX;

export const JobLinkSchema = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("address"),
    address: Schema.String,
    /** Another link came while this one waited, and the app did not use that one. */
    later: Schema.optionalKey(Schema.Literal(true)),
  }),
  Schema.Struct({ kind: Schema.Literal("refused") }),
]);

/** The address a link gave, or that the app refused the link. */
export type JobLink = typeof JobLinkSchema.Type;

/** The link the main process gives the page, or null for none. */
export const parseJobLink = Schema.decodeUnknownSync(Schema.NullOr(JobLinkSchema));

const REFUSED: JobLink = { kind: "refused" };

// The parts of a link, all of which are fixed but the address.
const PartsSchema = Schema.Struct({
  protocol: Schema.Literal(`${LINK_SCHEME}:`),
  host: Schema.Literal("new"),
  pathname: Schema.Literals(["", "/"]),
  username: Schema.Literal(""),
  password: Schema.Literal(""),
  hash: Schema.Literal(""),
  query: Schema.Tuple([Schema.Tuple([Schema.Literal("address"), Schema.String])]),
});
const partsOf = Schema.decodeUnknownOption(PartsSchema);

function addressIn(link: string): string | undefined {
  if (link.length > LINK_MAX || !URL.canParse(link)) return undefined;
  const { protocol, host, pathname, username, password, hash, searchParams } = new URL(link);
  const query = [...searchParams];
  const parts = partsOf({ protocol, host, pathname, username, password, hash, query });
  return Option.getOrUndefined(parts)?.query[0][1];
}

/** The link that carries `address` to the box of a new application. */
export const linkTo = (address: string): string => `${START}${encodeURIComponent(address)}`;

/** The job's address in `link`, as the box takes one, or that the link is refused. */
export function readJobLink(link: string): JobLink {
  const address = addressIn(link);
  // The box also takes an address with no scheme, but a page always knows its own whole one.
  if (address === undefined || !/^https?:\/\//i.test(address)) return REFUSED;
  const job = sentJob(address);
  if (job.kind !== "link" || job.link.length > SENT_MAX) return REFUSED;
  return { kind: "address", address: job.link };
}

const isJobLink = (word: string): boolean => word.toLowerCase().startsWith(`${LINK_SCHEME}:`);

/** The link among the words a program was started with, or undefined when there is none. */
export function jobLinkIn(words: readonly string[]): JobLink | undefined {
  const links = words.filter(isJobLink);
  const [link] = links;
  if (link === undefined) return undefined;
  return links.length === 1 ? readJobLink(link) : REFUSED;
}

/**
 * What waits once `came` comes while `held` waits. An address stays until the person opens or
 * dismisses it, and says when another link followed it. A refused link holds none, so it gives way.
 */
export function keepLink(held: JobLink | undefined, came: JobLink): JobLink {
  if (held?.kind !== "address") return came;
  const same = came.kind === "address" && came.address === held.address && came.later !== true;
  return same ? held : { ...held, later: true };
}

/** The words to start the app again with. The link among them did its work in the first start. */
export const withoutJobLinks = (words: readonly string[]): string[] =>
  words.filter((word) => !isJobLink(word));

/** The bookmark's address: a press opens the link with the address of the page it is pressed on. */
export const JOB_BOOKMARK = `javascript:void(location.href='${START}'+encodeURIComponent(location.href))`;

/** The channels of {@link JobLinkBridge}. */
export const LINK_CHANNELS = {
  came: "job-link:came",
  take: "job-link:take",
  copyBookmark: "job-link:copy-bookmark",
} as const;

/** What the page asks of the main process about links from outside the app. */
export interface JobLinkBridge {
  /** Takes the link a page outside the app sent, if the page has not taken it yet. */
  readonly takeJobLink: () => Promise<JobLink | undefined>;
  /** Calls `listener` as a link comes from outside the app, and returns the way to stop. */
  readonly onJobLink: (listener: () => void) => () => void;
  /** Copies the bookmark that sends such a link, and answers whether that worked. */
  readonly copyJobBookmark: () => Promise<boolean>;
}
