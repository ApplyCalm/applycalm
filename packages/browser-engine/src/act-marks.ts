// Which pages an act of the agent's may have reached, so it ends the person's press there and in no
// other tab (ARCHITECTURE §4.4). A change here is the owner's to read line by line (rule 28).

/** A page, or the domain one shows, where what was done can stay behind and reach a later page. */
type Place<P> = P | string;

/** An act of the agent's that runs now. */
interface Act<P> {
  readonly page: P;
  /** Every place it could reach at any moment since it began. */
  readonly reached: Set<Place<P>>;
  /** Whether its page could not be read at some moment, so it may have reached any. */
  everywhere: boolean;
}

/** Whether an act of the agent's may have left something on a domain. */
export type Acted = (domain: string) => boolean;

/** What can be read of the pages now. */
export interface Pages<P> {
  /** The pages whose scripts reach each other, `page` among them, or undefined when it cannot be read. */
  readonly groupOf: (page: P, acted: Acted) => readonly P[] | undefined;
  /**
   * The domains `page` shows, whose cookies, storage and workers go on when it leaves: its own, and
   * of its frames those that `acted` tells of.
   */
  readonly domainsOf: (page: P, acted: Acted) => readonly string[];
  /** Every page that shows `domain` now, itself or in any frame. */
  readonly holding: (domain: string) => readonly P[];
}

export interface ActMarks<P> {
  /** How many times an act began, ended or came to reach more, which a press keeps to be asked later. */
  readonly now: () => number;
  /** An act on `page` begins, until what this returns runs. */
  readonly starts: (page: P) => () => void;
  /** The acts that run on `page` are in its frames of `domains` from now on. */
  readonly inside: (page: P, domains: readonly string[]) => void;
  /** Whether an act runs now that may reach `page`, or any does when `page` cannot be read. */
  readonly runs: (page: P) => boolean;
  /** Whether an act that may reach `page` came to it, or ended, after `count`. */
  readonly since: (page: P, count: number) => boolean;
  /** Whether an act runs on any page, or one began or ended after `count`. */
  readonly anywhere: (count: number) => boolean;
  /** `page` shows something else or opened a tab, so what was done to it may reach other pages. */
  readonly changed: (page: P) => void;
  /** `opened` begins with what the agent did to `opener`, also where neither reaches the other. */
  readonly carries: (opener: P, opened: P) => void;
}

/** The count of the last act that may have reached each place, 0 where none did. */
function marksByPlace<P extends object>() {
  const pages = new WeakMap<P, number>();
  const domains = new Map<string, number>();
  const of = (place: Place<P>) =>
    (typeof place === "string" ? domains.get(place) : pages.get(place)) ?? 0;
  return {
    of,
    /** Raises the mark of `place` to `count`, and never takes a later one back. */
    raise: (place: Place<P>, count: number) => {
      if (count <= of(place)) return;
      if (typeof place === "string") domains.set(place, count);
      else pages.set(place, count);
    },
  };
}

/** Gives the places that `page` and its group are, and those that any place of `from` reaches now. */
function placesFrom<P extends object>({ groupOf, domainsOf, holding }: Pages<P>, acted: Acted) {
  const placesOf = (page: P): readonly Place<P>[] | undefined => {
    const group = groupOf(page, acted);
    return group?.flatMap((each): Place<P>[] => [each, ...domainsOf(each, acted)]);
  };
  /**
   * A page of `from` can have left the one the act is on, and go on to others by itself. A page that
   * holds a domain of `from` now can let its frame go before anything asks for it again.
   */
  const reachable = (from: ReadonlySet<Place<P>>) => {
    const places = new Set<Place<P>>();
    const pages = [...from].flatMap((each) => (typeof each === "string" ? holding(each) : [each]));
    for (const page of pages)
      if (!places.has(page)) for (const place of placesOf(page) ?? [page]) places.add(place);
    return places;
  };
  return { placesOf, reachable };
}

/** The acts that run, how far each reached, and the marks they left. */
function followed<P extends object>(pages: Pages<P>) {
  const counts = { now: 0, everywhere: 0 };
  const marks = marksByPlace<P>();
  const running = new Set<Act<P>>();
  const { placesOf, reachable } = placesFrom(pages, (domain) => marks.of(domain) > 0);
  /**
   * `act` may reach `places` from now on, which a press made before that does not outlast. A domain
   * marked first by this can tie more pages to them, so those they reach then join too.
   */
  const joins = (act: Act<P>, places: Iterable<Place<P>>) => {
    const comes = [...places].filter((place) => !act.reached.has(place));
    if (comes.length === 0) return;
    counts.now += 1;
    for (const place of comes) {
      act.reached.add(place);
      marks.raise(place, counts.now);
    }
    joins(act, reachable(act.reached));
  };
  /** Each of `places` has what was done to any, and so has each one they reach by that. */
  const shares = (places: ReadonlySet<Place<P>>) => {
    const latest = Math.max(...[...places].map(marks.of));
    if (latest === 0) return;
    for (const place of places) marks.raise(place, latest);
    const all = new Set([...places, ...reachable(places)]);
    if (all.size > places.size) shares(all);
  };
  const reaches = (act: Act<P>) => {
    if (!act.everywhere && placesOf(act.page) === undefined) {
      act.everywhere = true;
      counts.now += 1;
      counts.everywhere = counts.now;
    }
    joins(act, reachable(act.reached));
  };
  const ends = (act: Act<P>) => {
    // Out before anything is read, so no failed read leaves an act that never ends.
    if (!running.delete(act)) return;
    let read = false;
    try {
      reaches(act);
      read = true;
    } finally {
      // A press noted beside it is older than what its page may still do once it reaches another.
      counts.now += 1;
      for (const place of act.reached) marks.raise(place, counts.now);
      if (act.everywhere || !read) counts.everywhere = counts.now;
    }
  };
  return { counts, marks, running, placesOf, joins, shares, reaches, ends };
}

/** Follows the acts of the agent's over `pages`. */
export function actMarks<P extends object>(pages: Pages<P>): ActMarks<P> {
  const { counts, marks, running, placesOf, joins, shares, reaches, ends } = followed(pages);
  /**
   * What was done to one place of a group may reach each other one from now on, also what an act
   * that runs left on a domain its page is gone from. Gives the places, or undefined as placesOf.
   */
  const spreads = (page: P) => {
    const read = placesOf(page);
    const places = read ?? [page];
    for (const act of running) {
      reaches(act);
      if (places.some((place) => act.reached.has(place))) joins(act, places);
    }
    shares(new Set(places));
    return read;
  };
  const anywhere = (before: number) => running.size > 0 || counts.now > before;
  return {
    now: () => counts.now,
    starts: (page) => {
      const act: Act<P> = { page, reached: new Set(), everywhere: false };
      joins(act, [page]);
      reaches(act);
      running.add(act);
      return () => ends(act);
    },
    inside: (page, domains) => {
      for (const act of running) if (act.reached.has(page)) joins(act, domains);
    },
    runs: (page) => {
      if (spreads(page) === undefined) return running.size > 0;
      return [...running].some((act) => act.everywhere || act.reached.has(page));
    },
    since: (page, before) => {
      if (spreads(page) === undefined) return anywhere(before);
      return Math.max(marks.of(page), counts.everywhere) > before;
    },
    anywhere,
    changed: (page) => void spreads(page),
    carries: (opener, opened) => {
      spreads(opener);
      marks.raise(opened, marks.of(opener));
      for (const act of running) if (act.reached.has(opener)) joins(act, [opened]);
    },
  };
}
