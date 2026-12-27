// Whether the live page can ask the site card's question itself: the person sees a page of that very
// site, and the card has nothing more to read before the answer.
import type { PhoneJob } from "@applycalm/core/phone-link/job";
import { splitAddress } from "./address.ts";
import { endedOf } from "./line.ts";
import type { PageShown } from "./page-shown.ts";

type Site = NonNullable<PhoneJob["site"]>;

export function siteHere(
  site: PhoneJob["site"],
  { tab, drawn, bar }: Pick<PageShown, "tab" | "drawn" | "bar">,
): Site | undefined {
  if (site === null || tab === undefined) return undefined;
  if (drawn === undefined || endedOf(bar) !== undefined) return undefined;
  const { board, portal, framed, ashby } = site;
  if ([board, portal, framed, ashby].includes(true)) return undefined;
  const shown = splitAddress(tab.address).site.replace(/:\d+$/, "");
  return shown.toLowerCase() === site.domain.toLowerCase() ? site : undefined;
}
