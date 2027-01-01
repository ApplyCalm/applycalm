// What an import's second proposal lost of its first one. The person sees only the last, so a job
// left out, or taken off a file it stands in, would go without a word (ARCHITECTURE §7).
import type { ImportProposal, ProposedEntry } from "./import.ts";

const alike = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();

/** Whether two dates are one, as a year alone is with a month of it. */
const datesFit = (one: string, other: string): boolean =>
  one.startsWith(other) || other.startsWith(one);

type Dated = Pick<ProposedEntry, "startDate" | "endDate">;

/** Whether the two can be of one time. With no start, an entry's one date is its end. */
function timesFit(one: Dated, other: Dated): boolean {
  if (one.startDate !== null && other.startDate !== null)
    return datesFit(one.startDate, other.startDate);
  const [single, whole] = one.startDate === null ? [one, other] : [other, one];
  const only = single.endDate;
  const dates = [whole.startDate, whole.endDate].filter((date) => date !== null);
  return only === null || dates.length === 0 || dates.some((date) => datesFit(only, date));
}

/** `name` with one space for each run of them. The AI can put right the spaces of a file. */
const spaced = (name: string): string => name.trim().replaceAll(/\s+/g, " ");

const sameNames = (one: ProposedEntry, other: ProposedEntry): boolean =>
  one.type === other.type &&
  alike(spaced(one.org), spaced(other.org)) &&
  alike(spaced(one.title), spaced(other.title));

/** Whether the two have one kind, place, title and time, whatever their ids. */
const matches = (one: ProposedEntry, other: ProposedEntry): boolean =>
  sameNames(one, other) && timesFit(one, other);

/**
 * Whether `later` is `entry` put right under its id, with one of its names. An id given to another
 * entry is none, and two entries of no organisation share no place.
 */
function isPutRight(entry: ProposedEntry, later: ProposedEntry): boolean {
  if (entry.id !== later.id || entry.type !== later.type || !timesFit(entry, later)) return false;
  // Without two starts to compare, only `matches` says that they are one.
  if (entry.startDate === null || later.startDate === null) return false;
  return (
    (alike(entry.org, later.org) && entry.org.trim() !== "") || alike(entry.title, later.title)
  );
}

/** How sure it is that `later` is `entry` and no other: by its names, then its end, then its id. */
function sureness(entry: ProposedEntry, later: ProposedEntry): number {
  const [end, now] = [entry.endDate, later.endDate];
  const endFits = end === now || (end !== null && now !== null && datesFit(end, now));
  const says = [sameNames(entry, later), endFits, end === now, entry.id === later.id];
  return says.reduce((sum, isSo) => sum * 2 + (isSo ? 1 : 0), 0);
}

interface Again {
  readonly one: ProposedEntry;
  readonly sure: number;
}

/** For each entry of `earlier`, by its id, the ones of `later` that can be it, the surest first. */
function againOf(earlier: ImportProposal, later: ImportProposal) {
  // Under the id of one entry and the names of another, it is the other.
  const named = new Set(
    later.entries.filter((one) => earlier.entries.some((entry) => matches(entry, one))),
  );
  const isAgain = (entry: ProposedEntry, one: ProposedEntry) =>
    matches(entry, one) || (isPutRight(entry, one) && !named.has(one));
  return new Map(
    earlier.entries.map((entry): [string, readonly Again[]] => [
      entry.id,
      later.entries
        .filter((one) => isAgain(entry, one))
        .map((one) => ({ one, sure: sureness(entry, one) }))
        .toSorted((a, b) => b.sure - a.sure),
    ]),
  );
}

/** Which entries each file holds: those its CV lists, and those that name the file. */
function heldBy({ cvs, entries }: ImportProposal) {
  const listed = new Map(cvs.map(({ file, entryIds }) => [file, new Set(entryIds)]));
  const named = new Map(entries.map(({ id, files }) => [id, new Set(files)]));
  const lists = (file: string, id: string) => listed.get(file)?.has(id) === true;
  return {
    lists,
    holds: (file: string, id: string) => lists(file, id) || named.get(id)?.has(file) === true,
  };
}

/** An entry of the first proposal in one of its files, and what can be it there again. */
interface Place {
  /** None for an entry of no file. */
  readonly file: string | undefined;
  readonly entry: ProposedEntry;
  readonly again: readonly Again[];
}

function placesOf(earlier: ImportProposal, later: ImportProposal): readonly Place[] {
  const again = againOf(earlier, later);
  const [before, after] = [heldBy(earlier), heldBy(later)];
  const files = new Set([
    ...earlier.cvs.map(({ file }) => file),
    ...earlier.entries.flatMap((entry) => entry.files),
  ]);
  return earlier.entries.flatMap((entry): Place[] => {
    const all = again.get(entry.id) ?? [];
    const own = [...files].filter((file) => before.holds(file, entry.id));
    if (own.length === 0) return [{ file: undefined, entry, again: all }];
    return own.map((file) => {
      const isThere = before.lists(file, entry.id) ? after.lists : after.holds;
      return { file, entry, again: all.filter(({ one }) => isThere(file, one.id)) };
    });
  });
}

/**
 * Whether one entry cannot stand for both. Two jobs of one file stay two. Two files can share a
 * job, unless its names or times differ between them: then the person has to see both.
 */
function clash(one: Place, other: Place): boolean {
  if (one.file !== undefined && one.file === other.file) return true;
  const [a, b] = [one.entry, other.entry];
  if (!matches(a, b)) return true;
  // A lone date can name either end of the other file's contract.
  if (a.startDate === null || b.startDate === null) return false;
  return a.endDate !== null && b.endDate !== null && !datesFit(a.endDate, b.endDate);
}

/** Gives each place an entry of the second proposal, and moves others for it where that helps. */
function placer() {
  const holders = new Map<string, readonly Place[]>();
  const before: (readonly [string, readonly Place[]])[] = [];
  const held = (id: string) => holders.get(id) ?? [];
  const put = (id: string, now: readonly Place[]) => {
    before.push([id, held(id)]);
    holders.set(id, now);
  };
  const backTo = (length: number) => {
    for (const [id, was] of before.splice(length).toReversed()) holders.set(id, was);
  };
  const finds = (place: Place, tried: Set<string>): boolean => {
    const free = place.again.find(({ one }) => !held(one.id).some((other) => clash(other, place)));
    if (free !== undefined) {
      put(free.one.id, [...held(free.one.id), place]);
      return true;
    }
    return place.again.some(({ one: { id } }) => {
      if (tried.has(id)) return false;
      tried.add(id);
      const since = before.length;
      const moves = held(id).filter((other) => clash(other, place));
      put(id, [...held(id).filter((other) => !moves.includes(other)), place]);
      const moved = moves.every((other) => finds(other, tried));
      if (!moved) backTo(since);
      return moved;
    });
  };
  // What a search of a file went through in vain helps no later one of that file either.
  const inVain = new Map<Place["file"], ReadonlySet<string>>();
  return (place: Place) => {
    const tried = new Set(inVain.get(place.file));
    const found = finds(place, tried);
    if (!found) inVain.set(place.file, tried);
    return found;
  };
}

/** The files `later` gives no CV, and the ids of the entries it lost, or took off one of their files. */
export function lostFrom(earlier: ImportProposal, later: ImportProposal): readonly string[] {
  const finds = placer();
  const lost = new Set(
    placesOf(earlier, later)
      .toSorted((a, b) => (b.again[0]?.sure ?? 0) - (a.again[0]?.sure ?? 0))
      .filter((place) => !finds(place))
      .map(({ entry }) => entry.id),
  );
  const gone = earlier.cvs
    .map(({ file }) => file)
    .filter((file) => !later.cvs.some((cv) => cv.file === file));
  return [...gone, ...earlier.entries.map(({ id }) => id).filter((id) => lost.has(id))];
}
