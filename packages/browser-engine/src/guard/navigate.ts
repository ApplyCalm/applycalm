// Layer 1 of the action guard for moving between pages (ARCHITECTURE §4.4). The agent names a
// target, never an address it wrote, so it cannot send profile data out inside a link.

export type Target =
  /** The job link the person gave for this application. */
  | { readonly kind: "job-link" }
  /** A link of the current snapshot, by its reference. ApplyCalm loads it, never clicks it. */
  | { readonly kind: "snapshot-link"; readonly ref: string }
  /** A site's home address, with no path, query or fragment. */
  | { readonly kind: "site-home"; readonly address: string };

export interface PageLinks {
  readonly jobLink: string;
  /** Each link of the current snapshot: its reference and the address it points to. */
  readonly links: ReadonlyMap<string, string>;
  /** The hosts that a link of an earlier snapshot of this application, or a confirmed site, named. */
  readonly namedHosts: readonly string[];
  /**
   * While the agent fills a form, the hosts the person confirmed for the application: the tab
   * opens the job link and pages on these hosts, matched exactly, and no other (§4.4).
   */
  readonly filling?: readonly string[];
}

export type NavigateRefusal =
  | "unknown_link"
  | "not_web"
  | "not_a_home_address"
  | "unnamed_host"
  | "unconfirmed_host";

export type NavigateDecision =
  | { readonly verdict: "allow"; readonly address: string }
  | { readonly verdict: "refuse"; readonly reason: NavigateRefusal };

const refuse = (reason: NavigateRefusal): NavigateDecision => ({ verdict: "refuse", reason });

function parsed(address: string): URL | undefined {
  return URL.canParse(address) ? new URL(address) : undefined;
}

const isWeb = (url: URL): boolean => url.protocol === "https:" || url.protocol === "http:";

/** A home address: the scheme and the host, and nothing a page could read data from. */
function isHome(url: URL, written: string): boolean {
  // The port is the scheme's own, since a port the agent chose could carry data too.
  const bare = url.pathname === "/" && url.search === "" && url.hash === "" && url.port === "";
  const noSignIn = url.username === "" && url.password === "";
  return bare && noSignIn && !/[?#]/.test(written);
}

function addressOf(target: Target, page: PageLinks): NavigateDecision {
  if (target.kind === "job-link") return { verdict: "allow", address: page.jobLink };
  if (target.kind === "snapshot-link") {
    const address = page.links.get(target.ref);
    return address === undefined ? refuse("unknown_link") : { verdict: "allow", address };
  }
  const url = parsed(target.address);
  if (url === undefined || !isWeb(url) || !isHome(url, target.address))
    return refuse("not_a_home_address");
  return { verdict: "allow", address: url.href };
}

const hostOf = (address: string): string | undefined =>
  parsed(address)?.hostname.replace(/\.$/, "");

/**
 * A home address opens only on a host the application already named, or a site above one, since a
 * host the agent made up could carry profile data out in the lookup of its name (§4.4).
 */
function isNamed(host: string, page: PageLinks): boolean {
  const named = [page.jobLink, ...page.links.values()].map(hostOf);
  return [...named, ...page.namedHosts].some(
    (name) => name !== undefined && (name === host || name.endsWith(`.${host}`)),
  );
}

/** Whether the agent may open the target, and the address ApplyCalm loads when it may. */
export function decideNavigate(target: Target, page: PageLinks): NavigateDecision {
  const found = addressOf(target, page);
  if (found.verdict === "refuse") return found;
  const url = parsed(found.address);
  if (url === undefined || !isWeb(url)) return refuse("not_web");
  const host = url.hostname.replace(/\.$/, "");
  if (target.kind === "site-home" && !isNamed(host, page)) return refuse("unnamed_host");
  // The fill turn holds the profile, so it follows no link off the site the person confirmed.
  if (target.kind !== "job-link" && page.filling !== undefined && !page.filling.includes(host))
    return refuse("unconfirmed_host");
  return { verdict: "allow", address: url.href };
}
