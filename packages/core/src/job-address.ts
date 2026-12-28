// The address of a job without what sites add to follow the reader, so one job has one address on
// each look (ARCHITECTURE §6.6).

// Added to a link from anywhere, and never what a page is found by.
const FOLLOWS = /^(?:utm_.*|gclid|fbclid|msclkid|mc_[ce]id)$/i;
// Job sites' own marks of the same kind. Another site may tell its jobs apart by one of them.
const MARKS = /^(?:trk|trackingid|refid|ebp)$/i;

function without(address: string, extra: (name: string) => boolean): string {
  if (!URL.canParse(address)) return address;
  const url = new URL(address);
  const gone = [...url.searchParams.keys()].filter(extra);
  for (const name of gone) url.searchParams.delete(name);
  return gone.length === 0 ? address : url.href;
}

export const plainAddress = (address: string): string =>
  without(address, (name) => FOLLOWS.test(name));

const adds = (name: string) => FOLLOWS.test(name) || MARKS.test(name);

/** Whether an address tells its job without a mark: by a number in its path, or another parameter. */
function tellsJob(address: string): boolean {
  if (!URL.canParse(address)) return false;
  const { pathname, hash, searchParams } = new URL(address);
  return /\d/.test(pathname + hash) || [...searchParams.keys()].some((name) => !adds(name));
}

/** The shortest address of a job, with a job site's own marks off too where it needs none. */
export const jobAddress = (address: string): string =>
  tellsJob(address) ? without(address, adds) : plainAddress(address);

const PAGE_NUMBER = /^\d{1,4}$/;

/**
 * Whether `address` is the list at `from` on another page: the same but for small numbers in its
 * query. A longer number may name a place or a company.
 */
export function goesOnFrom(from: string, address: string): boolean {
  const [one, other] = [URL.parse(from), URL.parse(address)];
  if (one === null || other === null) return false;
  if (one.origin !== other.origin || one.pathname !== other.pathname) return false;
  const names = new Set([...one.searchParams.keys(), ...other.searchParams.keys()]);
  return [...names].every((name) => {
    const [was, now] = [one, other].map((url) => url.searchParams.getAll(name).join(" "));
    return was === now || [was, now].every((value) => !value || PAGE_NUMBER.test(value));
  });
}

/** The short addresses of `addresses` that more than one plain address has. */
export function sharedIn(addresses: Iterable<string>): ReadonlySet<string> {
  const plainOf = new Map<string, string>();
  const shared = new Set<string>();
  for (const address of addresses) {
    const [short, plain] = [jobAddress(address), plainAddress(address)];
    if ((plainOf.get(short) ?? plain) !== plain) shared.add(short);
    plainOf.set(short, plain);
  }
  return shared;
}

/** The links of one page, each short unless two that lead apart would become the same. */
export function jobAddresses<K>(links: ReadonlyMap<K, string>): ReadonlyMap<K, string> {
  const shared = sharedIn(links.values());
  return new Map(
    [...links].map(([key, address]) => {
      const short = jobAddress(address);
      return [key, shared.has(short) ? plainAddress(address) : short];
    }),
  );
}
