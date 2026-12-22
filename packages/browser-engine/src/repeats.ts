// Whether a request a page sends is one it sent before: a page that hears no answer sends its form
// again, and the site must get it once (ARCHITECTURE §4.4). A change here is the owner's to read
// line by line (rule 28).

/** A part of a body, as Electron gives it, whatever its types say: words, a file's path or neither. */
interface Part {
  readonly bytes?: Buffer;
  readonly file?: string;
}

/** A request as the session tells of it, which leaves its body out when it has none. */
interface Asked {
  readonly method: string;
  readonly url: string;
  readonly uploadData?: readonly Part[];
}

// Chromium parts the fields of a form by a mark of its own for each request.
const BOUNDARY = /------WebKitFormBoundary[0-9A-Za-z]{16}/g;

/** The words of a part of a body, or undefined for a file whose content Electron does not tell. */
function wordsOf(part: Part): string | undefined {
  if (part.bytes !== undefined) return part.bytes.toString("latin1");
  return part.file;
}

/**
 * What the request of `details` asks of its site: the same words as those of another request when
 * it only sends that one again. A file in a form is known by its field and its name. None for a
 * body that is a file or a stream alone, as one part of an upload may then look like the next.
 */
export function askOf({ method, url, uploadData = [] }: Asked): string | undefined {
  const words = uploadData.map(wordsOf);
  if (words.length > 0 && words.every((each) => each === undefined)) return undefined;
  return JSON.stringify([method, url, words.map((each) => each?.replaceAll(BOUNDARY, "") ?? null)]);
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

/** The tries of one request: when the first was sent, and those of the newest try. */
interface Tries<A> {
  readonly first: number;
  readonly newest: readonly [A, ...A[]];
  readonly at: number;
}

/**
 * `all` in the order their page first sent them, without those it sent again later: only the newest
 * try goes, whose answer the page still waits for. The others get no answer, since a page told that
 * one failed would send it again.
 */
export function onceEach<A extends Held>(all: readonly A[]): A[] {
  const tries = new Map<string | number, Tries<A>>();
  for (const one of all.toSorted((a, b) => a.request - b.request)) {
    const { request, at } = one;
    const key = one.ask ?? request;
    const before = tries.get(key);
    const first = before?.first ?? request;
    const together = before !== undefined && at - before.at < AT_ONCE_MS;
    tries.set(key, { first, newest: together ? [...before.newest, one] : [one], at });
  }
  return [...tries.values()]
    .flatMap(({ first, newest }) =>
      newest.map((one) => ({ one, place: first + one.request - newest[0].request })),
    )
    .toSorted((a, b) => a.place - b.place)
    .map(({ one }) => one);
}
