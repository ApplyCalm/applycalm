// Layer 1 of the action guard for moving between pages (ARCHITECTURE §4.4). The agent names a
// target, never an address it writes in that turn, so it cannot send profile data out inside a link.
// The confirmed form's address was written by the first turn, which has no profile (Questions 60).

import { keptOff } from "./managed.ts";
import { onConfirmedSite } from "./site.ts";

export type Target =
  /** The job link the person gave for this application. */
  | { readonly kind: "job-link" }
  /** While the agent fills, the form the person confirmed, at the address their site card showed. */
  | { readonly kind: "confirmed-form" }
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
  /** While the agent fills a form: the tab opens the job link and pages on its sites, and no other. */
  readonly filling?: Filling;
}

/** The site of a fill (§4.4): the cards the person confirmed, matched as site.ts does, and the form. */
export interface Filling {
  readonly sites: readonly string[];
  readonly form: string;
}

export type NavigateRefusal =
  | "unknown_link"
  | "not_web"
  | "not_a_home_address"
  | "unnamed_host"
  | "unconfirmed_host"
  /** While the agent fills, the person took the confirmed form's site back, so nothing can fill it. */
  | "form_taken_back"
  /** The confirmed form opens only while the agent fills it. */
  | "not_filling"
  /** An organisation keeps the agent off the site, whoever named or confirmed it (managed.ts). */
  | "managed_site";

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
  if (target.kind === "confirmed-form")
    return page.filling === undefined
      ? refuse("not_filling")
      : { verdict: "allow", address: page.filling.form };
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
  if (keptOff(url.href)) return refuse("managed_site");
  const host = url.hostname.replace(/\.$/, "");
  const allow: NavigateDecision = { verdict: "allow", address: url.href };
  // The fill turn holds the profile, so it opens nothing off the sites the person confirmed but the
  // job link. A confirmed site is no name the agent made up, so it needs no page to name it.
  if (page.filling !== undefined) {
    const { sites, form } = page.filling;
    if (target.kind === "job-link" || onConfirmedSite(url.href, sites)) return allow;
    return refuse(onConfirmedSite(form, sites) ? "unconfirmed_host" : "form_taken_back");
  }
  return target.kind === "site-home" && !isNamed(host, page) ? refuse("unnamed_host") : allow;
}
