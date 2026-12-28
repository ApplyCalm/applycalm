// The name one site goes by, for a question of where the agent came from (docs/ARCHITECTURE.md §4.5).
// Who may type or open where is asked by the exact host, never by this.

/** `host` with no www, which a site often adds, and no dot, with which a fully written name ends. */
export const siteHost = (host: string): string =>
  host
    .toLowerCase()
    .replace(/\.$/, "")
    .replace(/^www\./, "");

/** The same of the host in `address`, or nothing where it has none. */
export const siteOf = (address: string): string => siteHost(URL.parse(address)?.hostname ?? "");
