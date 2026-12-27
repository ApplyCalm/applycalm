// The sites the pages of an application led to: what a link names on a page of another site. A site
// that names itself says nothing of how anyone came to it.

// A host's name, without the dot a fully written name ends with, as the guard reads it.
export const hostOf = (address: string): string =>
  URL.parse(address)?.hostname.replace(/\.$/, "") ?? "";

/** `host` with no www, which a site often adds to its own name. */
const bare = (host: string) => host.replace(/^www\./, "");

/** The hosts `links` of the page at `address` name, but for the page's own. */
export function ledFrom(links: ReadonlyMap<string, string>, address: string): readonly string[] {
  const own = bare(hostOf(address));
  const named = [...links.values()].map(hostOf).filter((host) => host !== "" && bare(host) !== own);
  return [...new Set(named)];
}

/** The hosts the links of the pages read name, from `initial` on, and those another site led to. */
export interface HostsRead {
  /** Adds what the links of the page on show name. */
  readonly add: (links: ReadonlyMap<string, string>) => void;
  readonly found: Readonly<Record<"namedHosts" | "ledHosts", () => readonly string[]>>;
}

/** Such hosts of the pages of one tab, whose address `now` gives. */
export function hostsRead(initial: Iterable<string>, now: () => string): HostsRead {
  const [named, led] = [new Set<string>(initial), new Set<string>()];
  return {
    found: { namedHosts: () => [...named], ledHosts: () => [...led] },
    add: (links) => {
      for (const link of links.values()) if (hostOf(link) !== "") named.add(hostOf(link));
      for (const host of ledFrom(links, now())) led.add(host);
    },
  };
}
