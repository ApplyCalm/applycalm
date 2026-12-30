// Which page sent a form that loads in a tab: a page can send its form into a window it named, and
// the form leaves on that page's presses (ARCHITECTURE §4.4). A page not known gives none, so no
// press counts for its form. A change here is the owner's to read line by line (rule 28).

/** A navigation, or the request of one, with the frame it loads in when Electron names it. */
interface Sent {
  readonly url: string;
  readonly frame?: { readonly frameTreeNodeId: number } | null | undefined;
}

export interface Senders<Page extends object> {
  /** Notes that `from`, or a page not known, starts the navigation `sent` in `page`. */
  readonly note: (page: Page, sent: Sent, from: Page | undefined) => void;
  /** The page that sent the form of the request `sent` in `page`, once for each note. */
  readonly of: (page: Page, sent: Sent) => Page | undefined;
}

/** Where a frame was sent, and by which page. */
interface Note<Page> {
  readonly url: string;
  readonly page: Page | undefined;
}

/** An address without its fragment, which a request leaves out. */
export const unhashed = (url: string): string => url.split("#", 1)[0] ?? url;

export function sendersOf<Page extends object>(): Senders<Page> {
  // By the frame's id, so another frame's navigation changes none. A page that is gone takes its
  // frames' notes along, as a request that asks for no page's form takes none.
  const sentInto = new WeakMap<Page, Map<number, Note<Page>>>();
  // The addresses that another page sent a frame of this one to, when Electron named no frame, each
  // with how often.
  const unnamed = new WeakMap<Page, Map<string, number>>();
  /** Whether such a note is left for `address` in `page`, which this takes. */
  const takesUnnamed = (page: Page, address: string): boolean => {
    const notes = unnamed.get(page);
    const count = notes?.get(address) ?? 0;
    if (count > 1) notes?.set(address, count - 1);
    else notes?.delete(address);
    return count > 0;
  };
  return {
    note: (page, { url, frame }, from) => {
      const id = frame?.frameTreeNodeId;
      if (id !== undefined && from === page) sentInto.get(page)?.delete(id);
      else if (id !== undefined) {
        const notes = sentInto.get(page) ?? new Map<number, Note<Page>>();
        sentInto.set(page, notes.set(id, { url: unhashed(url), page: from }));
      } else if (from !== page) {
        const notes = unnamed.get(page) ?? new Map<string, number>();
        unnamed.set(page, notes.set(unhashed(url), (notes.get(unhashed(url)) ?? 0) + 1));
      }
    },
    of: (page, { url, frame }) => {
      const id = frame?.frameTreeNodeId;
      // Taken first, so the note of a request that names no frame either ends with it.
      if (takesUnnamed(page, unhashed(url)) || id === undefined) return undefined;
      const notes = sentInto.get(page);
      const sent = notes?.get(id);
      if (sent === undefined) return page;
      notes?.delete(id);
      return sent.url === unhashed(url) ? sent.page : undefined;
    },
  };
}
