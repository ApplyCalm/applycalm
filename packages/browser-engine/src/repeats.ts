// Whether a request a page sends is one it sent before: a page that hears no answer sends its form
// again, and the site must get it once (ARCHITECTURE §4.4). A change here is the owner's to read
// line by line (rule 28).

/** A part of a body, as Electron gives it: its bytes, or none for a file, whose content it keeps. */
interface Part {
  readonly bytes?: Buffer;
}

/** A request as the session tells of it, which leaves its body out when it has none. */
interface Asked {
  readonly method: string;
  readonly url: string;
  readonly uploadData?: readonly Part[];
}

// Chromium parts the fields of a form by a mark of its own for each request.
const BOUNDARY = /------WebKitFormBoundary[0-9A-Za-z]{16}/g;

/**
 * What the request of `details` asks of its site: the same words as those of another request when
 * it only sends that one again. None for a body with a file or a stream in it: Electron tells
 * nothing of what that holds, so another file of the same name would look the same.
 */
export function askOf({ method, url, uploadData = [] }: Asked): string | undefined {
  const words = uploadData.flatMap(({ bytes }) => bytes?.toString("latin1") ?? []);
  if (words.length < uploadData.length) return undefined;
  return JSON.stringify([method, url, words.map((each) => each.replaceAll(BOUNDARY, ""))]);
}

/** A request held for the person, with what it asks when that is known. */
interface Held {
  readonly request: number;
  readonly ask: string | undefined;
  /** When the page sent it. */
  readonly at: number;
}

// A page sends again only once it has heard nothing for a while. What it sends sooner than this
// after the same request is no retry, as a page may save many alike at one moment.
const AT_ONCE_MS = 500;

/**
 * `all` in the order their page sent them, without those it sent again: only the newest try goes,
 * whose answer the page still waits for. The others get no answer, since a page told that one
 * failed would send it again. One sent again after another request is no repeat, as an answer
 * changed and changed back is not.
 */
export function onceEach<A extends Held>(all: readonly A[]): A[] {
  const going: A[] = [];
  // The newest try of the last request, which are several when they were sent at one moment.
  let newest: A[] = [];
  for (const one of all.toSorted((a, b) => a.request - b.request)) {
    const before = newest.at(-1);
    const again = before?.ask !== undefined && before.ask === one.ask;
    if (again && one.at - before.at < AT_ONCE_MS) {
      newest.push(one);
      continue;
    }
    if (!again) going.push(...newest);
    newest = [one];
  }
  return [...going, ...newest];
}
