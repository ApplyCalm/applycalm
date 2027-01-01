// Whether a request carries a form's answers: once the agent gave a page a file, no read of the page
// tells what its scripts then do, but what it sends does (ARCHITECTURE §4.4, layer 3). A change here
// is the owner's to read line by line (rule 28).
import { alike, type Body, fieldsOf, onlyField } from "./fields.ts";
import { LEAST_CHARS } from "./pressed-form.ts";

// A longer value may hold a whole form in a code. Plain words are none: each is short, and no number or
// sign among them stands for a letter, so an answer in them is found.
const MOST_CHARS = 40;
const CODED = /[\p{L}\p{M}+/=_-]{41}|[\\%&\p{N}]/u;

/** A request to `url` with `body`. */
interface Asked {
  readonly url: string;
  readonly body?: Body | undefined;
}

/** The names and the answers of a form's fields, as its page showed them. */
interface Answers {
  readonly names: readonly string[];
  readonly values: readonly string[];
  /** The answers that a page may look up as the only field of a request (pressed-form.ts). */
  readonly typed?: readonly string[];
}

/**
 * Whether the request to `url` with `body` holds, whole, an answer of the form, or two of its names,
 * or an answer `typed` that is not its only field. A file's name often holds the person's, and tells
 * nothing of the form.
 */
export function carries(asked: Asked, { names, values, typed = [] }: Answers): boolean {
  const { fields, words } = fieldsOf(asked);
  const said = new Set(fields.flatMap(({ value, file }) => (file ? [] : value.trim())));
  const named = new Set(fields.map(({ name }) => name));
  // Words of no known form may still hold JSON, as several texts of it in one body do.
  const says = (value: string) =>
    said.has(alike(value).trim()) || words.includes(JSON.stringify(value));
  const asks = (name: string) =>
    named.has(alike(name)) || words.includes(`${JSON.stringify(name)}:`);
  const isForm = (one: string) =>
    (mentions(asked, [one]) || plain(words).includes(plain(one))) &&
    plain(onlyField(asked)?.value ?? "") !== plain(one);
  return values.some(says) || names.filter(asks).length > 1 || typed.some(isForm);
}

const plain = (text: string): string => alike(text).trim().toLowerCase();

/**
 * Whether a field of the request to `url` with `body` holds one of `values` among its other words, as
 * one with several answers written together does. One too short to tell a form by stands in many.
 */
export function mentions(asked: Asked, values: readonly string[]): boolean {
  const said = fieldsOf(asked).fields.flatMap(({ value, file }) => (file ? [] : plain(value)));
  const told = values.map(plain).filter((value) => value.length >= LEAST_CHARS);
  return told.some((value) => said.some((one) => one.includes(value)));
}

/** Whether a field of the request to `url` with `body` holds `answer` and nothing else. */
export function gives(asked: Asked, answer: string): boolean {
  const value = plain(answer);
  return (
    value !== "" && fieldsOf(asked).fields.some((one) => !one.file && plain(one.value) === value)
  );
}

/** Each long value of the request that may be a code, with the name of its field. */
export const longOf = (asked: Asked): string[] =>
  fieldsOf(asked)
    .fields.filter(({ value }) => value.trim().length > MOST_CHARS && CODED.test(value))
    .map(({ name, value }) => `${name}=${value}`);

/** Whether the request is shown to hold `answer`, and nothing of what stands `beside` it. */
export const givesAlone = (asked: Asked, answer: string, beside: Answers): boolean =>
  shapeOf(asked) !== undefined &&
  gives(asked, answer) &&
  longOf(asked).every((one) => plain(one).endsWith(`=${plain(answer)}`)) &&
  !carries(asked, beside) &&
  !mentions(asked, beside.values);

/**
 * How the request to `url` with `body` is built: the names of its fields, each as often as it
 * comes, or `one` when it has a single field. Undefined when it has none, or holds what no one read:
 * words that are no field, or a file.
 */
export function shapeOf(asked: Asked): string | undefined {
  const { fields, words } = fieldsOf(asked);
  const unread = asked.body?.some(({ bytes }) => bytes === undefined) === true;
  if (unread || words.trim() !== "" || fields.some(({ file }) => file)) return undefined;
  if (fields.length < 2) return fields.length === 0 ? undefined : "one";
  return JSON.stringify(fields.map(({ name }) => name).toSorted());
}
