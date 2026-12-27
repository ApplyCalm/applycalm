// Whether the live page can ask the site card's question itself: the person sees the very page the
// card asks about, and the card has nothing more to read before the answer. Any other page is
// answered on the card, where the whole address stands.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { endedOf } from "./line.ts";
import type { PageShown } from "./page-shown.ts";

type Site = NonNullable<PhoneJob["site"]>;

/** The scheme, the host, the port and the path of `address`. On a host that many employers share,
 * the path alone tells whose page it is. */
function pageOf(address: string): string | undefined {
  const [, site = "", path = ""] = /^(https?:\/\/[^/?#]+)([^?#]*)/iu.exec(address) ?? [];
  return site === "" ? undefined : `${site.toLowerCase()}${path.replace(/\/$/u, "")}`;
}

export function siteHere(
  site: PhoneJob["site"],
  { tab, drawn, bar, old }: Pick<PageShown, "tab" | "drawn" | "bar" | "old">,
): Site | undefined {
  if (site === null || tab === undefined || drawn === undefined || old) return undefined;
  if (bar?.loading === true || endedOf(bar) !== undefined) return undefined;
  const { board, portal, framed, ashby } = site;
  if ([board, portal, framed, ashby].includes(true)) return undefined;
  const asked = pageOf(site.address);
  // The picture can still be of the page the tab showed before.
  const seen = [tab.address, drawn.address].every((address) => pageOf(address) === asked);
  return asked !== undefined && seen ? site : undefined;
}
