// The sites an organisation keeps the agent off (ARCHITECTURE §4.4). The app sets them once, as it
// starts, from the organisation's settings file, and every move, read and act asks here. A change
// here is the owner's to read line by line (AGENTS.md, rule 28).

let sites: readonly string[] = [];

/** Keeps the agent off each host of `hosts` and every host under it, from now on. */
export function keepOffSites(hosts: readonly string[]): void {
  sites = hosts;
}

/** Whether the page at `address` is on a site the agent is kept off. A blob is on its page's site. */
export function keptOff(address: string): boolean {
  const parsed = URL.parse(address);
  const url = parsed?.protocol === "blob:" ? URL.parse(parsed.pathname) : parsed;
  const host = url?.hostname.replace(/\.$/, "") ?? "";
  return sites.some((site) => host === site || host.endsWith(`.${site}`));
}
