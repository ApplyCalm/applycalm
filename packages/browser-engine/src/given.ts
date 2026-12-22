// Whether a page sends its form once the agent gave a field of it a file or a tick: no read of the
// page tells what its scripts then do, but what it sends does (ARCHITECTURE §4.4, layer 3). A change
// here is the owner's to read line by line (rule 28).
import type { WebContents } from "electron";
import type { ElementHandle } from "playwright-core";
import { MOST_MS, pressTried, savedBefore, waitsStill } from "./agent-press.ts";
import { answersOf, type FormAnswers } from "./pressed-form.ts";
import { reachedFrom } from "./reach.ts";

/** When the agent gave a page an answer, and what its form held, or null when that was not read. */
interface Given {
  readonly at: number;
  readonly answers: FormAnswers | null;
}

// What loads a page or a frame of it, as a form does that carries its fields in its address.
const PLACES = new Set(["mainFrame", "subFrame", "object"]);
const given = new WeakMap<object, Given>();

/** A request, with its body's parts as Electron gives them. One of a file tells nothing of it. */
interface Asked {
  readonly method: string;
  readonly url: string;
  readonly resourceType: string;
  readonly uploadData?: readonly { readonly bytes?: Buffer }[];
}

/** Notes that the agent gives `field` of `page` its answer, before the page hears of it. */
export async function answerGiven(page: WebContents, field: ElementHandle): Promise<void> {
  const answers = await answersOf(field);
  const at = Date.now();
  for (const each of [page, ...reachedFrom(page)]) given.set(each, { at, answers });
}

/** The agent acts on `page` again, so what the page sends from now on is no longer of that answer. */
export function givenOver(page: WebContents): void {
  for (const each of [page, ...reachedFrom(page)]) given.delete(each);
}

// A name or a value as a form, a JSON text or an address writes it, whole: a file's name often
// holds the person's, and tells nothing of the form.
const namedIn = (text: string, name: string): boolean =>
  [` name="${name}"`, `${JSON.stringify(name)}:`, `&${encodeURIComponent(name)}=`].some((one) =>
    text.includes(one),
  );
const valueIn = (text: string, value: string): boolean =>
  [
    `\r\n\r\n${value}\r\n`,
    JSON.stringify(value),
    `=${encodeURIComponent(value)}&`,
    `=${encodeURIComponent(value).replaceAll("%20", "+")}&`,
  ].some((one) => text.includes(one));

/** Whether `text`, what a request carries, holds an answer of `answers`, or two of its names. */
export const carries = (text: string, { names, values }: FormAnswers): boolean =>
  values.some((value) => valueIn(text, value)) ||
  names.filter((name) => namedIn(text, name)).length > 1;

/**
 * Whether the request of `details` sends the form of `page` for the answer the agent gave it. One to
 * an address the page saved to before is a save, as after an answer's button.
 */
export function sendsForm(page: object, details: Asked, at: number): boolean {
  const last = given.get(page);
  if (last === undefined || at - last.at > MOST_MS || savedBefore(page, details.url)) return false;
  // What a script only asks for is not weighed after a press either.
  if (details.method === "GET" && !PLACES.has(details.resourceType)) return false;
  const body = (details.uploadData ?? [])
    .map(({ bytes }) => bytes?.toString("utf8") ?? "")
    .join("");
  if (last.answers === null) return details.method !== "GET";
  return carries(`&${body}&${URL.parse(details.url)?.search.slice(1) ?? ""}&`, last.answers);
}

/** What `page` sends waits for the person from now on, as after a button that sent its form. */
export function holdsForm(page: object, { url }: Asked, at: number): void {
  waitsStill(page, at);
  pressTried(page, at, url);
}
