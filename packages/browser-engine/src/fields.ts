// The fields a request carries, read as its site reads them, whichever way its page wrote them: a
// form by its two encodings, a JSON text or an address (ARCHITECTURE §4.4). A change here is the
// owner's to read line by line (rule 28).

/** A request's body as Electron gives it, in parts. One of a file has no bytes, only its place. */
export type Body = readonly { readonly bytes?: Buffer }[];

/** A field a request carries. One that takes a file has the file's name for its value. */
export interface Field {
  readonly name: string;
  readonly value: string;
  readonly file?: true;
}

/** `text` with its line breaks alike, which a form sends as two characters and a script as one. */
export const alike = (text: string): string => text.toWellFormed().replaceAll(/\r\n?/g, "\n");

/** A field of a form, as its name and its value are written. */
export const fieldOf = ([name, value]: readonly [string, string]): Field => ({
  name: alike(name),
  value: alike(value),
});

/** The fields of an address's query, or of a body written as one. */
const inQuery = (text: string): Field[] => [...new URLSearchParams(text)].map(fieldOf);

// A form in parts writes these characters of a name so, as they would end it.
const ESCAPED = { "%22": '"', "%0D": "\r", "%0A": "\n" };
const unescaped = (name: string): string =>
  Object.entries(ESCAPED).reduce((text, [code, char]) => text.replaceAll(code, char), name);

/** The word `key` of the first line of a part, as `name` is, or nothing when it has none. */
const wordOf = (head: string, key: string): string | undefined => {
  const found = new RegExp(`(?:^|[\\s;])${key}="([^"]*)"`, "i").exec(head)?.[1];
  return found === undefined ? undefined : unescaped(found);
};

/** The fields of a form sent in parts, or nothing when `text` is no such form. */
function inParts(text: string): Field[] | undefined {
  // The line that parts the fields comes first.
  const mark = /^--[^\r\n]+(?=\r\n)/.exec(text)?.[0];
  if (mark === undefined) return undefined;
  return text.split(mark).flatMap((part) => {
    const at = part.indexOf("\r\n\r\n");
    // What stands before the first part or after the last one is no part.
    if (at < 0) return [];
    const head = part.slice(0, at);
    // A part that names no field may still hold the form, as one of JSON does.
    const name = wordOf(head, "name") ?? "";
    const file = wordOf(head, "filename");
    if (file !== undefined) return [{ name: alike(name), value: alike(file), file: true as const }];
    return [fieldOf([name, part.slice(at + 4).replace(/\r\n$/, "")])];
  });
}

/** The fields of a form of `body`, by either of the two ways a browser writes one. */
export function formIn(body: Body): Field[] | undefined {
  const text = textOf(body);
  // A form written as an address has no space or quote of its own.
  return inParts(text) ?? (/^[^\s"={]+=[^\s"]*$/.test(text) ? inQuery(text) : undefined);
}

/** The words of `body`, with nothing for a file, of whose content Electron tells nothing. */
const textOf = (body: Body): string =>
  Buffer.concat(body.flatMap(({ bytes }) => bytes ?? [])).toString("utf8");

/** What a JSON text holds, each value under its nearest name. */
function inJson(value: unknown, name = ""): Field[] {
  if (Array.isArray(value)) return value.flatMap((each: unknown) => inJson(each, name));
  if (typeof value === "object" && value !== null)
    return Object.entries(value).flatMap(([key, each]: [string, unknown]) => {
      const inside = inJson(each, key);
      return inside.length === 0 ? [fieldOf([key, ""])] : inside;
    });
  const said = typeof value === "string" ? value : JSON.stringify(value);
  return value === null ? [] : [fieldOf([name, said])];
}

/** Whether `value` is what one field of a form can hold. */
const isPlain = (value: unknown): boolean => ["string", "number", "boolean"].includes(typeof value);

/** Nothing in place of a number that JavaScript gives back in another way than it is written. */
function asWritten(_name: string, value: unknown, ...[written]: readonly unknown[]): unknown {
  const has = typeof written === "object" && written !== null;
  const source: unknown = has ? Reflect.get(written, "source") : undefined;
  return typeof value === "number" && String(value) !== source ? null : value;
}

/**
 * The fields of `body` when it is a JSON text that says no more than a form can: plain values, each
 * under a name. What stands around a value in any other may be all that tells two of them apart, and
 * so may the digits of a number that JavaScript can't hold.
 */
export function flatIn(body: Body): Field[] | undefined {
  const json = body.every(({ bytes }) => bytes !== undefined)
    ? jsonOf(textOf(body), asWritten)
    : undefined;
  if (typeof json !== "object" || json === null || Array.isArray(json)) return undefined;
  const values = Object.values(json).map((one: unknown) => (Array.isArray(one) ? one : [one]));
  const flat = values.length > 0 && values.every((all) => all.length > 0 && all.every(isPlain));
  return flat ? inJson(json) : undefined;
}

/**
 * The field of the request to `url` with `body` when it has one in all, by what a form can say.
 * Nothing when it has more, or holds a file or words that are no such form.
 */
export function onlyField({ url, body = [] }: { url: string; body?: Body | undefined }) {
  const read = body.every(({ bytes }) => bytes !== undefined) ? body : undefined;
  const sent = body.length === 0 ? [] : read && (formIn(read) ?? flatIn(read));
  const [one, ...more] = [...inQuery(URL.parse(url)?.search ?? ""), ...(sent ?? [])];
  return sent === undefined || more.length > 0 || one?.file ? undefined : one;
}

/** `text` read as JSON, each part of it as `reads` gives it, or nothing when it is none. */
function jsonOf(text: string, reads?: Parameters<typeof JSON.parse>[1]): unknown {
  if (!/^\s*[[{]/.test(text)) return undefined;
  try {
    return JSON.parse(text, reads);
  } catch {
    // Words that only begin as JSON does are the page's own.
    return undefined;
  }
}

// A field may hold a JSON text, as one that carries a whole form does, and that may hold another.
const MOST_INSIDE = 4;

/** `fields`, with those that a JSON text in one of them holds. */
const opened = (fields: readonly Field[], left = MOST_INSIDE): Field[] =>
  fields.flatMap((one) => {
    const json = left === 0 || one.file ? undefined : jsonOf(one.value);
    return json === undefined ? [one] : [one, ...opened(inJson(json), left - 1)];
  });

/** Every field the request to `url` with `body` carries, and its words when it is no form. */
export function fieldsOf({ url, body = [] }: { url: string; body?: Body | undefined }): {
  readonly fields: readonly Field[];
  readonly words: string;
} {
  const form = formIn(body);
  const words = form === undefined ? textOf(body) : "";
  const json = jsonOf(words);
  const fields = form ?? (json === undefined ? [] : inJson(json));
  const query = inQuery(URL.parse(url)?.search ?? "");
  return { fields: opened([...query, ...fields]), words: json === undefined ? words : "" };
}
