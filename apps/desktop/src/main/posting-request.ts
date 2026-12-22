// The posting watch's one request (ARCHITECTURE §6.3): a GET of the job's address from Node's own
// HTTP stack, so no cookie, profile or session of the browser goes with it, and no personal data.
import { lookup } from "node:dns";
import { type IncomingMessage, request as plainRequest } from "node:http";
import { request as secureRequest } from "node:https";
import type { LookupFunction } from "node:net";
import { allPublic, judgeAddress } from "@applycalm/browser-engine/guard/public";
import type { PostingAnswer } from "@applycalm/core/postings";
import { matchesAddress, type Playbook } from "@applycalm/harness-bridge/playbooks";

// A site that has not answered by then has given no answer, which changes nothing (§6.3).
const ANSWER_MS = 30_000;

/** What the job's system answers for a closed posting, and its own addresses, from its playbook. */
export type ClosedSigns = Pick<Playbook, "url_patterns" | "posting_closed">;

// What any site answers for a closed posting, with or without a playbook (ATS_PLAYBOOKS.md).
const CLOSED: readonly number[] = [404, 410];

// Words are looked for in this much of a page.
const PAGE_CHARACTERS = 1_000_000;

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

/** What a site answered: its status, where it moved the page to, and the page when it was read. */
interface Answered {
  readonly status: number;
  readonly movedTo: string | undefined;
  readonly page: string;
}

/** What `response` says. The status is most often the answer, so its page is read only on `reads`. */
async function answeredBy(response: IncomingMessage, reads: boolean): Promise<Answered> {
  const { statusCode: status = 0, headers } = response;
  let page = "";
  response.setEncoding("utf8");
  if (reads)
    for await (const part of response) {
      page += String(part);
      if (page.length > PAGE_CHARACTERS) break;
    }
  response.destroy();
  return { status, movedTo: headers.location, page };
}

/**
 * What `url` answers one GET with, or undefined when no site answered: it could not be
 * reached, its name is off the public web, or its time ran out. A name is looked up with
 * `publicLookup`, an address written as one was judged already.
 */
function ask({ url, named }: Asked, reads: boolean): Promise<Answered | undefined> {
  const send = url.protocol === "https:" ? secureRequest : plainRequest;
  return new Promise((resolve) => {
    let answers = false;
    const request = send(
      url,
      {
        // A page that is read comes as plain text.
        headers: { ...headersOf(url), ...(reads ? { "accept-encoding": "identity" } : {}) },
        // A connection of its own, which no other request shares and which closes after this one,
        // where fetch asked the site to keep it open.
        agent: false,
        signal: AbortSignal.timeout(ANSWER_MS),
        ...(named ? { lookup: publicLookup } : {}),
      },
      (response) => {
        answers = true;
        // A page cut short gives no answer.
        answeredBy(response, reads).then(resolve, () => resolve(undefined));
      },
    );
    request.on("error", () => resolve(undefined));
    // A connection that ends with no answer, as one that switches to another protocol does.
    request.on("close", () => {
      if (!answers) resolve(undefined);
    });
    request.end();
  });
}

const plain = (words: string) => words.replaceAll(/\s+/g, " ").trim().toLowerCase();

/** The words `page` shows, without its tags, its scripts and its styles. */
function wordsShown(page: string): string {
  const shown: string[] = [];
  let inside: string | undefined;
  for (const part of `>${page}`.split("<")) {
    const tag = /^\/?[a-z]+/i.exec(part)?.[0].toLowerCase();
    if (inside !== undefined && tag !== `/${inside}`) continue;
    inside = tag === "script" || tag === "style" ? tag : undefined;
    if (inside === undefined) shown.push(part.slice(part.indexOf(">") + 1));
  }
  return plain(shown.join(""));
}

const NO_SIGNS: ClosedSigns = { url_patterns: [], posting_closed: [] };

/** What one answer says: closed, open, or where the system itself moved the posting to. */
function judge({ status, movedTo, page }: Answered, from: URL, signs: ClosedSigns) {
  const closed = signs.posting_closed;
  if (CLOSED.includes(status) || closed.some((sign) => "status" in sign && sign.status === status))
    return "closed";
  if (status >= 200 && status < 300) {
    const words = wordsShown(page);
    const says = closed.some((sign) => "text" in sign && words.includes(plain(sign.text)));
    return says ? "closed" : "open";
  }
  const moved = movedTo === undefined ? null : URL.parse(movedTo, from);
  if (status < 300 || status >= 400 || moved === null) return "other";
  if (closed.some((sign) => "redirect" in sign && matchesAddress(sign.redirect, moved.href)))
    return "closed";
  const own = (address: string) => signs.url_patterns.some((each) => matchesAddress(each, address));
  return own(from.href) && own(moved.href) ? moved : "other";
}

/**
 * What `address` answers to one GET: closed for a 404, a 410 or what `signs` of its system's
 * playbook name, open for a page, and anything else counts as no answer. A redirect is followed
 * once and only between two of the system's own addresses, so no other site is asked, and each
 * address only on the public web.
 */
export async function answerOf(address: string, signs = NO_SIGNS): Promise<PostingAnswer> {
  const reads = signs.posting_closed.some((sign) => "text" in sign);
  const answerAt = async (at: string) => {
    // Judged once, so the address the request goes to is the one judged.
    const asked = askedOf(at);
    const answered = asked === undefined ? undefined : await ask(asked, reads);
    return asked === undefined || answered === undefined
      ? "other"
      : judge(answered, asked.url, signs);
  };
  const first = await answerAt(address);
  if (!(first instanceof URL)) return first;
  const second = await answerAt(first.href);
  return second instanceof URL ? "other" : second;
}
