// Whether the live page can ask the site card's question itself: the person sees the very page the
// card asks about, and the card has nothing more to read before the answer. Any other page is
// answered on the card, where the whole address stands.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { endedOf } from "./line.ts";
import type { PageShown } from "./page-shown.ts";

type Site = NonNullable<PhoneJob["site"]>;

/** `address` with its scheme and host in small letters. On a host that many employers share, any of
 * the rest can tell whose page it is, so all of it counts. */
const pageOf = (address: string) =>
  address.replace(/^https?:\/\/[^/?#]+/iu, (site) => site.toLowerCase());

export function siteHere(
  site: PhoneJob["site"],
  { tab, drawn, bar, old }: Pick<PageShown, "tab" | "drawn" | "bar" | "old">,
): Site | undefined {
  if (site === null || tab === undefined || drawn === undefined || old) return undefined;
  // The computer says only of the tab it shows whether its page opened.
  if (bar === undefined || bar.loading || endedOf(bar) !== undefined) return undefined;
  const { board, portal, framed, ashby } = site;
  if ([board, portal, framed, ashby].includes(true)) return undefined;
  const asked = pageOf(site.address);
  // The picture can still be of the page the tab showed before.
  return pageOf(tab.address) === asked && pageOf(drawn.address) === asked ? site : undefined;
}
