// Whether a request a page sends is one it sent before: a page that hears no answer sends its form
// again, and the site must get it once (ARCHITECTURE §4.4). A change here is the owner's to read
// line by line (rule 28).
import { type Body, formIn } from "./fields.ts";

/** A request as the session tells of it, which leaves its body out when it has none. */
interface Asked {
  readonly method: string;
  readonly url: string;
  readonly uploadData?: Body;
}

/**
 * What the request of `details` asks of its site: the same as another when it may only send that one
 * again. A form asks the same whichever way it is written. Electron tells nothing of what a file
 * holds, so two files of one name in one field are taken for one.
 */
export function askOf({ method, url, uploadData = [] }: Asked): string {
  const words = uploadData.map(({ bytes }) => bytes?.toString("latin1") ?? null);
  return JSON.stringify([method, url, formIn(uploadData) ?? words]);
}

/** Whether `url` is a socket's. */
export const isSocket = (url: string): boolean => /^wss?:/i.test(url);

/** A request held for the person, with what it asks. */
interface Held {
  readonly request: number;
  readonly ask: string;
  readonly url: string;
  /** Whether a script of the page sent it. A load the browser waits on would else never end. */
  readonly script: boolean;
}

/**
 * `all` in the order their page sent them, each once, however often it was sent: one press sends one
 * application. The newest try goes, whose answer the page still waits for, or the browser's own form
 * in place of a script's. The others get no answer, since a page told that one failed would send it
 * again. Two sockets to one address are two talks, and no try of the same.
 */
export function onceEach<A extends Held>(all: readonly A[]): A[] {
  const going = new Map<string, A>();
  for (const one of all.toSorted((a, b) => a.request - b.request)) {
    const ask = isSocket(one.url) ? String(one.request) : one.ask;
    if (one.script && going.get(ask)?.script === false) continue;
    // Taken out first, so it stands where its newest try does.
    going.delete(ask);
    going.set(ask, one);
  }
  return [...going.values()];
}
