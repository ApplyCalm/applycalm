// Reads, before the agent presses a button or picks in a list, what a form sent for it can carry in
// its address (ARCHITECTURE §4.4, layer 3). A change here is the owner's to read line by line (rule 28).
import { setTimeout } from "node:timers/promises";
import { Schema } from "effect";
import type { ElementHandle, Frame } from "playwright-core";
import type { PressedForm } from "./agent-press.ts";
import { type Kit, kitOnPage } from "./written.ts";

const Read = Schema.Struct({
  names: Schema.Array(Schema.String),
  /** Where the browser takes the form, as the page wrote it, and what it is written from. */
  to: Schema.optionalKey(Schema.Tuple([Schema.String, Schema.String])),
  /** Whether the page kept a part of it from being read. */
  unread: Schema.Boolean,
});

const Answers = Schema.Struct({
  /** The names of the fields a person sees, but for those that take a file. */
  names: Schema.Array(Schema.String),
  /** What the person or the agent wrote in them, long enough to tell one form from another. */
  values: Schema.Array(Schema.String),
});
export type FormAnswers = typeof Answers.Type;

const readAnswers = Schema.decodeUnknownSync(Schema.NullOr(Answers));
const readForm = Schema.decodeUnknownSync(Read);

/**
 * The names of the fields a person sees, in open shadow roots too, and of all that the form of
 * `node` holds when it goes by GET, with where the browser takes that form when it `sends` it.
 */
function formOnPage(node: unknown, { kit, sends }: { kit: Kit; sends: boolean }): unknown {
  const { call, listOf, state } = kit;
  const said = (of: unknown, name: string): string | undefined => {
    const value = call("Element", "getAttribute", of, name);
    return typeof value === "string" ? value : undefined;
  };
  const seen = (root: unknown, kind: "Document" | "DocumentFragment"): unknown[] => {
    const find = (selector: string) => listOf(call(kind, "querySelectorAll", root, selector));
    const roots = find("*").flatMap((each) => call("Element", "shadowRoot", each) ?? []);
    const fields = find('input:not([type="hidden" i]), select, textarea');
    return [...fields, ...roots.flatMap((each) => seen(each, "DocumentFragment"))];
  };
  const page = call("Node", "ownerDocument", node);
  const tag = call("Element", "localName", node);
  const kinds = {
    input: "HTMLInputElement",
    button: "HTMLButtonElement",
    select: "HTMLSelectElement",
    textarea: "HTMLTextAreaElement",
  };
  const kind = Object.entries(kinds).find(([one]) => one === tag)?.[1];
  // A field or a button drawn of parts has no form of its own, though its page can send the one
  // around it, out of a shadow root too.
  const around = (at: unknown, steps = 0): unknown => {
    if (at === null || at === undefined || steps > 64) return null;
    const root = call("Node", "getRootNode", at);
    const whole = call("Node", "getRootNode", at, { composed: true });
    const next = () =>
      root === whole ? null : around(call("ShadowRoot", "host", root), steps + 1);
    return call("Element", "closest", at, "form") ?? next();
  };
  const form = (kind === undefined ? null : call(kind, "form", node)) ?? around(node);
  const method = (said(node, "formmethod") ?? said(form, "method") ?? "get").toLowerCase();
  const named = (of: unknown[]) => of.flatMap((each) => said(each, "name") || []);
  const names = named(seen(page, "Document"));
  if ((form ?? null) === null || method === "post" || method === "dialog")
    return { names, unread: state.unread };
  names.push(...named(listOf(call("HTMLFormElement", "elements", form))));
  // A button that is a picture sends where on it the press came.
  const own = said(node, "name") ?? "";
  if (said(node, "type")?.toLowerCase() === "image")
    names.push(...["x", "y"].map((one) => (own === "" ? one : `${own}.${one}`)));
  const action = said(node, "formaction") ?? said(form, "action") ?? "";
  const to = action.trim() === "" ? call("Document", "URL", page) : action;
  const from = call("Node", "baseURI", node);
  return { names, ...(sends ? { to: [to, from] } : {}), unread: state.unread };
}

/**
 * What a form sent for a press of `element` can carry in its address, or null when the page keeps
 * that from being read. `sends` tells whether the press makes the browser itself send the form.
 */
export async function formOf(element: ElementHandle, sends: boolean): Promise<PressedForm | null> {
  const kit = await element.evaluateHandle(kitOnPage);
  try {
    const { names, to, unread } = readForm(await element.evaluate(formOnPage, { kit, sends }));
    if (unread) return null;
    if (to === undefined) return { names };
    const address = URL.parse(...to)?.href;
    return address === undefined ? null : { names, to: address };
  } finally {
    await kit.dispose();
  }
}

// A shorter answer, such as "Yes", may stand in anything a page sends.
export const LEAST_CHARS = 4;
// The inputs that hold words of the person's. A tick or a choice says little by itself.
export const WORDED = ["text", "email", "tel", "url", "search", "number"];

/** What the fields of the page of `node` hold, in open shadow roots too, or null when unread. */
function answersOnPage(
  node: unknown,
  { kit, worded, least }: { kit: Kit; worded: readonly string[]; least: number },
): unknown {
  const { call, listOf, state } = kit;
  const roots: unknown[] = [call("Node", "ownerDocument", node)];
  const fields: unknown[] = [];
  for (const [at, root] of roots.entries()) {
    const kind = at === 0 ? "Document" : "DocumentFragment";
    const find = (selector: string) => listOf(call(kind, "querySelectorAll", root, selector));
    fields.push(...find('input:not([type="hidden" i], [type="file" i]), select, textarea'));
    for (const each of find("*")) roots.push(...[call("Element", "shadowRoot", each) ?? []].flat());
  }
  const valueOf = (field: unknown): unknown => {
    const tag = call("Element", "localName", field);
    if (tag === "textarea") return call("HTMLTextAreaElement", "value", field);
    const type = tag === "input" ? String(call("HTMLInputElement", "type", field)) : "";
    return worded.includes(type) ? call("HTMLInputElement", "value", field) : "";
  };
  const texts = (all: unknown[], from = least) => [
    ...new Set(all.filter((one) => typeof one === "string" && one.trim().length >= from)),
  ];
  const names = fields.map((each) => call("Element", "getAttribute", each, "name"));
  const answers = { names: texts(names, 1), values: texts(fields.map(valueOf)) };
  return state.unread ? null : answers;
}

/** What the document of `field` asks and holds, or null when it keeps that from being read. */
async function answersOf(field: ElementHandle): Promise<FormAnswers | null> {
  const kit = await field.evaluateHandle(kitOnPage);
  try {
    const asked = { kit, worded: WORDED, least: LEAST_CHARS };
    return readAnswers(await field.evaluate(answersOnPage, asked));
  } finally {
    await kit.dispose();
  }
}

// A frame that answers no read by now, as one still on its way, is unread.
const FRAME_MS = 1000;

// A frame that goes away or fails as it is read may have held any of the answers.
const unread = (): null => null;

/** What the fields of `frame` ask and hold, or null when it was not read. */
async function answersInFrame(frame: Frame): Promise<FormAnswers | null> {
  const read = async () => {
    const root = await frame.$(":root");
    if (root === null) return { names: [], values: [] };
    try {
      return await answersOf(root);
    } finally {
      await root.dispose();
    }
  };
  return Promise.race([read().catch(unread), setTimeout(FRAME_MS, null)]);
}

/**
 * What the page of `field` asks and holds, in each of its frames, as one can hold the file field
 * and another the names. Null when any of them keeps that from being read.
 */
export async function answersIn(field: ElementHandle): Promise<FormAnswers | null> {
  const frames = (await field.ownerFrame())?.page().frames() ?? [];
  const all = await Promise.all(frames.map(answersInFrame));
  const read = all.filter((one) => one !== null);
  if (frames.length === 0 || read.length < all.length) return null;
  return {
    names: [...new Set(read.flatMap(({ names }) => names))],
    values: [...new Set(read.flatMap(({ values }) => values))],
  };
}
