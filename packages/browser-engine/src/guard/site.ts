// The site the person confirmed on a site card, as layer 6 and a fill's moves match a page against
// it (ARCHITECTURE §4.5): its host, its port and its scheme, so the same host on another port or
// over plain http is another site.

/**
 * The site of a web page at `address`: its scheme, its host without the dot a fully written name
 * ends with, and its port when it is not its scheme's own. A page that is no web page has none,
 * as a blob or a frame of about:blank, though its address may name a site.
 */
export function siteOf(address: string): string | undefined {
  const url = URL.parse(address);
  if (url === null || (url.protocol !== "https:" && url.protocol !== "http:")) return undefined;
  const host = url.hostname.replace(/\.$/, "");
  if (host === "") return undefined;
  return `${url.protocol}//${host}${url.port === "" ? "" : `:${url.port}`}`;
}

/**
 * The sites a confirmed card's address names. The card shows no scheme, so an http card on its
 * scheme's own port names its https site too, where such a form moves; it names no other port.
 */
function sitesOf(card: string): string[] {
  const site = siteOf(card);
  if (site === undefined) return [];
  const url = new URL(card);
  return url.protocol === "http:" && url.port === "" ? [site, `https:${site.slice(5)}`] : [site];
}

/** Whether the page at `address` is on the site of one of the cards the person confirmed. */
export function onConfirmedSite(address: string, cards: readonly string[]): boolean {
  const page = siteOf(address);
  return page !== undefined && cards.some((card) => sitesOf(card).includes(page));
}
