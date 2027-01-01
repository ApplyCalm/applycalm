// The job link in what the person copied. Nothing else of it is taken, as a copied text can hold
// anything.

/** What nobody sees: a space of any width, or a mark that turns the direction of the writing. */
const UNSEEN = /[\s\p{Z}\p{Cf}]/u.source;

/** A browser copies an address with these encoded, so they belong to the text around it. ’ can stand
 * in a name of the address, so only one at its end ends it. */
const END = new RegExp(
  `${UNSEEN}|[<>"]|(?![!-~’])[\\p{Ps}\\p{Pe}\\p{Quotation_Mark}\\p{Terminal_Punctuation}…]`,
  "u",
);
const NOTHING = new RegExp(`^${UNSEEN}*$`, "u");

/** What closes a sentence or a quotation after a link. */
const AFTER = /[.,;:!?'’]$/;

/** What opens each bracket. One that the link opened itself is a part of it. */
const OPENS: Readonly<Record<string, string>> = { ")": "(", "]": "[", "}": "{" };

const count = (text: string, sign: string) => text.split(sign).length - 1;

/** The link without the signs at its end that belong to the text around it. */
function trimmed(link: string): string {
  const extra = new Map<string, number>();
  let end = link.length;
  for (; end > 0; end -= 1) {
    const last = link.charAt(end - 1);
    if (AFTER.test(last)) continue;
    const opens = OPENS[last];
    if (opens === undefined) break;
    const left = extra.get(last) ?? count(link, last) - count(link, opens);
    if (left <= 0) break;
    extra.set(last, left - 1);
  }
  return link.slice(0, end);
}

export function linkIn(text: string): string | undefined {
  const at = text.search(/https?:\/\//i);
  if (at === -1) return undefined;
  const [whole = ""] = text.slice(at).split(END, 1);
  const around = [text.slice(0, at), text.slice(at + whole.length)];
  // A link that was copied by itself can end in any sign.
  const link = around.every((part) => NOTHING.test(part)) ? whole : trimmed(whole);
  return /^https?:\/\/[^/]/i.test(link) ? link : undefined;
}
