// What the person sent from the message box of a new application (ARCHITECTURE §5, step 1): a job
// link, or words that name a company and role. The page and the main process both read it here,
// so the box sends only what a run starts from.
import { addressToOpen } from "@applycalm/browser-engine/address";

/** The most characters the app takes from the box, which a found link keeps to as well. */
export const SENT_MAX = 2000;

// One word that starts as an address with a scheme does, such as file: or javascript:.
const SCHEMED = /^[a-z][a-z\d+.-]*:/i;

export type SentJob =
  | { readonly kind: "link"; readonly link: string }
  | { readonly kind: "words"; readonly words: string }
  | { readonly kind: "none" };

/**
 * The link `sent` is, as the tab would open it, or the words it is, trimmed. One word with a
 * scheme the tab may not open is neither, so no search is made for a file's address. Nor is text
 * past the limit, which the main process would refuse.
 */
export function sentJob(sent: string): SentJob {
  if (sent.length > SENT_MAX) return { kind: "none" };
  const text = sent.trim();
  const address = addressToOpen(text);
  if (address !== undefined) return { kind: "link", link: address.href };
  if (text === "" || (!/\s/.test(text) && SCHEMED.test(text))) return { kind: "none" };
  return { kind: "words", words: text };
}
