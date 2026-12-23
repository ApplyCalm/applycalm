// Whether a request carries a form's answers: once the agent gave a page a file, no read of the page
// tells what its scripts then do, but what it sends does (ARCHITECTURE §4.4, layer 3). A change here
// is the owner's to read line by line (rule 28).
import { alike, type Body, fieldsOf } from "./fields.ts";

/** The names and the answers of a form's fields, as its page showed them. */
interface Answers {
  readonly names: readonly string[];
  readonly values: readonly string[];
}

/**
 * Whether the request to `url` with `body` holds, whole, an answer of the form, or two of its names.
 * A file's name often holds the person's, and tells nothing of the form.
 */
export function carries(
  asked: { readonly url: string; readonly body?: Body | undefined },
  { names, values }: Answers,
): boolean {
  const { fields, words } = fieldsOf(asked);
  const said = new Set(fields.flatMap(({ value, file }) => (file ? [] : value.trim())));
  const named = new Set(fields.map(({ name }) => name));
  // Words of no known form may still hold JSON, as several texts of it in one body do.
  const says = (value: string) =>
    said.has(alike(value).trim()) || words.includes(JSON.stringify(value));
  const asks = (name: string) =>
    named.has(alike(name)) || words.includes(`${JSON.stringify(name)}:`);
  return values.some(says) || names.filter(asks).length > 1;
}
