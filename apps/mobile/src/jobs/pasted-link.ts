// The job link in what the person copied. Nothing else of it is taken, as a copied text can hold
// anything.

/** What closes a sentence or a quotation after a link, in both directions of writing. */
const AFTER = /[.,;:!?'"،؛؟»”’\]}>]$/;

const count = (text: string, sign: string) => text.split(sign).length - 1;

/** Whether the last sign belongs to the text around the link. */
const isAround = (link: string): boolean =>
  AFTER.test(link) || (link.endsWith(")") && count(link, ")") > count(link, "("));

export function linkIn(text: string): string | undefined {
  let link = /https?:\/\/[^\s<>"“”«»،؛]+/i.exec(text)?.[0];
  while (link !== undefined && isAround(link)) link = link.slice(0, -1);
  return link !== undefined && /^https?:\/\/[^/]/i.test(link) ? link : undefined;
}
