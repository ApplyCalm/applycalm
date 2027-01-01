// Whether a request a page sends is one it sent before: a page that hears no answer sends its form
// again, and the site must get it once (ARCHITECTURE §4.4). A change here is the owner's to read
// line by line (rule 28).
import { type Body, type Field, flatIn, formIn } from "./fields.ts";

/** A request as the session tells of it, which leaves its body out when it has none. */
interface Asked {
  readonly method: string;
  readonly url: string;
  readonly uploadData?: Body;
}

/** Whether `url` is a socket's. */
export const isSocket = (url: string): boolean => /^wss?:/i.test(url);

/** What a request asks of its site. Two of one `key` may be one that its page sent again. */
export interface Ask {
  readonly key: string;
  /** Where it goes and how, which two tries of one form share. */
  readonly to: string;
  /** The fields of its form in the order of their names, unless it carries none that can be read. */
  readonly form: readonly Field[] | undefined;
  /** The field the browser adds to the form for the button the agent pressed for it, if known. */
  readonly button: Field | undefined;
}

const byName = (one: Field, other: Field): number =>
  one.name < other.name ? -1 : Number(one.name > other.name);

/**
 * What the request of `details` asks, sent while the agent's press of `button` counted. A form asks
 * the same whichever way it is written and in whatever order its names come. Electron tells nothing
 * of what a file holds, so two files of one name in one field are taken for one. A page that hears
 * nothing over a socket connects again, often with a new id in the query, so a socket goes by its
 * path alone.
 */
export function askOf({ method, url, uploadData = [] }: Asked, button?: Field): Ask {
  const words = uploadData.map(({ bytes }) => bytes?.toString("latin1") ?? null);
  const asked = isSocket(url) ? url.split("?", 1)[0] : url;
  // A sort keeps the order of the values under one name.
  const form = (formIn(uploadData) ?? flatIn(uploadData))?.toSorted(byName);
  const to = JSON.stringify([method, asked]);
  return { key: JSON.stringify([to, form ?? words]), to, form, button };
}

const isField = (one: Field | undefined, other: Field | undefined): boolean =>
  one?.name === other?.name && one?.value === other?.value && one?.file === other?.file;

/**
 * Whether `one` asks what `other` does with the field of `button` more. It can stand anywhere among
 * the values of its name, and the first place where the two part is one that it can have.
 */
function hasMore(one: Ask, other: Ask, button: Field | undefined): boolean {
  const [form, less] = [one.form, other.form];
  if (button === undefined || form === undefined || less === undefined) return false;
  if (one.to !== other.to || form.length !== less.length + 1) return false;
  const at = form.findIndex((field, place) => !isField(field, less[place]));
  return (
    isField(form[at], button) &&
    form.slice(at + 1).every((field, place) => isField(field, less[at + place]))
  );
}

/**
 * How `one` and `other` are the same request: `same` when they ask exactly the same, `more` when
 * only `one` has the field of the button pressed for either, and `less` when only `other` has it.
 * Undefined when they are two.
 */
export function likeness(one: Ask, other: Ask): "same" | "more" | "less" | undefined {
  if (one.key === other.key) return "same";
  const buttons = [one.button, other.button];
  if (buttons.some((button) => hasMore(one, other, button))) return "more";
  return buttons.some((button) => hasMore(other, one, button)) ? "less" : undefined;
}

/** A request held for the person, with what it asks. */
interface Held {
  readonly request: number;
  readonly ask: Ask;
  /** Whether a script of the page sent it. A load the browser waits on would else never end. */
  readonly script: boolean;
}

/** Whether `one` goes in place of `next`, a later try of it that is as `like` says. */
const staysFor = (one: Held, next: Held, like: ReturnType<typeof likeness>): boolean =>
  one.script === next.script ? like === "more" : !one.script;

/**
 * `all` in the order their page sent them, each once, however often it was sent: one press sends one
 * application. The newest try goes, whose answer the page still waits for. The browser's own form
 * goes in place of any script's, and a script's that names the button pressed in place of one that
 * does not, as its site takes the step by that name. The others get no answer, since a page told
 * that one failed would send it again.
 */
export function onceEach<A extends Held>(all: readonly A[]): A[] {
  let going: A[] = [];
  for (const next of all.toSorted((a, b) => a.request - b.request)) {
    const alike = going.flatMap((one) => {
      const like = likeness(one.ask, next.ask);
      return like === undefined ? [] : [{ one, like }];
    });
    if (alike.some(({ one, like }) => staysFor(one, next, like))) continue;
    // The ones it takes the place of go, so it stands where the newest try does.
    going = [...going.filter((one) => !alike.some((other) => other.one === one)), next];
  }
  return going;
}
