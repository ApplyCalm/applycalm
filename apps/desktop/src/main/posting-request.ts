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

// The ports the Fetch standard keeps every request off, as other protocols use them, which Node's
// fetch refused before this request was Node's own. Port 0 is no site's.
const BAD_PORTS = new Set([
  0, 1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102,
  103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465,
  512, 513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993,
  995, 1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668,
  6669, 6679, 6697, 10080,
]);

/** The job's address to ask, and whether its host is a name, which the request looks up. */
interface Asked {
  readonly url: URL;
  readonly named: boolean;
}

/**
 * The job's address to ask, or undefined for one off the public web as it is written, on a port
 * the web's requests never use, or with a name or password, which the request would send.
 */
function askedOf(address: string): Asked | undefined {
  const url = URL.parse(address);
  if (url === null || (url.protocol !== "https:" && url.protocol !== "http:")) return undefined;
  if (url.username !== "" || url.password !== "") return undefined;
  if (url.port !== "" && BAD_PORTS.has(Number(url.port))) return undefined;
  const judged = judgeAddress(url.href);
  return "public" in judged && !judged.public ? undefined : { url, named: "host" in judged };
}

export const requestable = (address: string): string | undefined => askedOf(address)?.url.href;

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

/** The headers Node's fetch sent before, so a site answers as it did (§4.6): brotli over https alone. */
export const headersOf = (url: URL) => ({
  accept: "*/*",
  "accept-language": "*",
  "sec-fetch-mode": "cors",
  "user-agent": "node",
  "accept-encoding": url.protocol === "https:" ? "br, gzip, deflate" : "gzip, deflate",
});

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
        headers: headersOf(url),
        // A connection of its own, which no other request shares and which closes after this one,
        // where fetch asked the site to keep it open.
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
    // A connection that ends with no answer, as one that switches to another protocol does.
    request.on("close", () => resolve(undefined));
    request.end();
  });
}

/**
 * What `address` answers to one GET: closed for a 404 or a 410, open for a page, and anything
 * else, a redirect too, counts as no answer. A redirect is not followed, so the one request goes
 * to the job's address only, and only on the public web.
 */
export async function answerOf(address: string): Promise<PostingAnswer> {
  // Judged once, so the address the request goes to is the one judged.
  const asked = askedOf(address);
  if (asked === undefined) return "other";
  const status = await statusOf(asked.url, asked.named);
  if (status === undefined) return "other";
  if (CLOSED.includes(status)) return "closed";
  return status >= 200 && status < 300 ? "open" : "other";
}
