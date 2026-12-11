// The posting watch's one request (ARCHITECTURE §6.3): a GET of the job's address from Node's own
// HTTP stack, so no cookie, profile or session of the browser goes with it, and no personal data.
import { lookup } from "node:dns";
import { request as plainRequest } from "node:http";
import { request as secureRequest } from "node:https";
import type { LookupFunction } from "node:net";
import { allPublic, judgeAddress } from "@applycalm/browser-engine/guard/public";
import type { PostingAnswer } from "@applycalm/core/postings";

// A site that has not answered by then has given no answer, which changes nothing (§6.3).
const ANSWER_MS = 30_000;

// What a site with no playbook answers for a closed posting (ATS_PLAYBOOKS.md, `posting_closed`).
const CLOSED: readonly number[] = [404, 410];

/** The job's address to ask, or undefined for one off the public web as it is written. */
export function requestable(address: string): string | undefined {
  const url = URL.parse(address);
  if (url === null || (url.protocol !== "https:" && url.protocol !== "http:")) return undefined;
  const judged = judgeAddress(url.href);
  return "public" in judged && !judged.public ? undefined : url.href;
}

const offTheWeb = (host: string) =>
  Object.assign(new Error(`${host} is not on the public web`), { code: "ERR_NOT_PUBLIC" });

/**
 * Looks `host` up as Node does, and gives its addresses only when all of them are on the public
 * web, so the request connects to an address this check passed and never to one a second lookup
 * gives.
 */
export const publicLookup: LookupFunction = (host, options, done) => {
  lookup(host, { ...options, all: true }, (error, found) => {
    if (error !== null) return done(error, "");
    const [first] = found;
    if (first === undefined || !allPublic(found.map(({ address }) => address)))
      return done(offTheWeb(host), "");
    if (options.all === true) done(null, found);
    else done(null, first.address, first.family);
  });
};

/**
 * The status `url` answers one GET with, or undefined when no site answered: it could not be
 * reached, its name is off the public web, or its time ran out. A name is looked up with
 * `publicLookup`, an address written as one was judged already.
 */
function statusOf(url: URL, named: boolean): Promise<number | undefined> {
  const send = url.protocol === "https:" ? secureRequest : plainRequest;
  return new Promise((resolve) => {
    const request = send(
      url,
      {
        // The words Node's fetch sent before, so a site answers as it did (§4.6).
        headers: { "user-agent": "node", accept: "*/*" },
        // One connection of its own, so no other request's connection is used.
        agent: false,
        signal: AbortSignal.timeout(ANSWER_MS),
        ...(named ? { lookup: publicLookup } : {}),
      },
      (response) => {
        // The status is the answer, so the page is not read.
        response.destroy();
        resolve(response.statusCode);
      },
    );
    request.on("error", () => resolve(undefined));
    request.end();
  });
}

/**
 * What `address` answers to one GET: closed for a 404 or a 410, open for a page, and anything
 * else, a redirect too, counts as no answer. A redirect is not followed, so the one request goes
 * to the job's address only, and only on the public web.
 */
export async function answerOf(address: string): Promise<PostingAnswer> {
  const url = URL.parse(address);
  if (url === null) return "other";
  const judged = judgeAddress(url.href);
  if ("public" in judged && !judged.public) return "other";
  const status = await statusOf(url, "host" in judged);
  if (status === undefined) return "other";
  if (CLOSED.includes(status)) return "closed";
  return status >= 200 && status < 300 ? "open" : "other";
}
