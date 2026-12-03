// The posting watch's one request (ARCHITECTURE §6.3): a GET of the job's address from Node's own
// HTTP stack, so no cookie, profile or session of the browser goes with it, and no personal data.
import { isRestricted } from "@applycalm/browser-engine/guard/restricted";
import type { PostingAnswer } from "@applycalm/core/postings";

// A site that has not answered by then has given no answer, which changes nothing (§6.3).
const ANSWER_MS = 30_000;

// What a site with no playbook answers for a closed posting (ATS_PLAYBOOKS.md, `posting_closed`).
const CLOSED: readonly number[] = [404, 410];

/** The job's address to ask, or undefined for one off the web or on a restricted site (§4). */
export function requestable(address: string): string | undefined {
  if (!URL.canParse(address)) return undefined;
  const url = new URL(address);
  if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
  return isRestricted(url.hostname) ? undefined : url.href;
}

// Node's fetch rejects with a TypeError when the site cannot be reached, and with a TimeoutError
// once the signal's time is up.
const unreached = (error: unknown): boolean =>
  error instanceof TypeError || (error instanceof DOMException && error.name === "TimeoutError");

/**
 * What `address` answers to one GET: closed for a 404 or a 410, open for a page, and anything
 * else, a redirect too, counts as no answer. A redirect is not followed, so the one request goes
 * to the job's address only.
 */
export async function answerOf(address: string): Promise<PostingAnswer> {
  let response: Response;
  try {
    response = await fetch(address, {
      redirect: "manual",
      signal: AbortSignal.timeout(ANSWER_MS),
    });
  } catch (error) {
    if (unreached(error)) return "other";
    throw error;
  }
  await response.body?.cancel();
  if (CLOSED.includes(response.status)) return "closed";
  return response.ok ? "open" : "other";
}
