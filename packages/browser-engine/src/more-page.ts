// What the page shows of a control that may show more of a list: where it stands and what a person
// sees there (guard/more.ts, ARCHITECTURE §4.4). A change here is the owner's to read line by line
// (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle } from "playwright-core";
import type { MoreControl } from "./guard/more.ts";
import { isAfterList } from "./more-list.ts";
import { type Css, cssOnPage, type Kit, kitOnPage } from "./written.ts";

const DIALOG =
  'dialog, [popover], [role~="dialog" i], [role~="alertdialog" i], [aria-modal="true" i]';
// Under half of its strength a control reads as switched off, or as the thing under it.
const FAINTEST = 0.5;
// What draws or holds words that no text or name of the control tells.
const HOLDS = "input, select, textarea, iframe, object, embed, video, canvas, [contenteditable]";
const OFF = ':disabled, [aria-disabled="true" i]';

const Around = Schema.Struct({
  inForm: Schema.Boolean,
  inDialog: Schema.Boolean,
  off: Schema.Boolean,
  labels: Schema.Array(Schema.String),
  /** The words on the control itself, or null when the page kept some part from being read. */
  own: Schema.NullOr(Schema.Array(Schema.String)),
});
const Sight = Schema.Struct({
  shown: Schema.Boolean,
  /** From 0 to 1. */
  strength: Schema.Number,
});
// What the page's own code answers is parsed.
const readSight = Schema.decodeUnknownSync(Sight);
const readAround = Schema.decodeUnknownSync(Around);

interface Asked {
  readonly kit: Kit;
  readonly css: Css;
  readonly dialog: string;
  readonly off: string;
  readonly holding: string;
  readonly line: readonly unknown[];
}

/** `node` and each element around it, through slots and out of shadow roots. */
function lineOnPage(node: unknown, { call, charge, state }: Kit): unknown[] {
  const outOf = (element: unknown): unknown => {
    const root = call("Node", "getRootNode", element);
    const host = call("Node", "nodeType", root) === 11 ? call("ShadowRoot", "host", root) : null;
    const slot = call("Element", "assignedSlot", element);
    return slot ?? call("Node", "parentElement", element) ?? host;
  };
  const line: unknown[] = [];
  for (let at = node; at !== null && at !== undefined && !state.unread; at = outOf(at)) {
    charge(1);
    line.push(at);
  }
  return line;
}

/** Whether `node` is drawn at all, and how much of its strength is left to it. */
function sightOnPage(
  node: unknown,
  { kit, line, inked }: Pick<Asked, "kit" | "line"> & { readonly inked: boolean },
): unknown {
  const { call, state } = kit;
  const styleOf = (element: unknown, name: string): string => {
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    const styles: unknown =
      typeof computed === "function" ? Reflect.apply(computed, globalThis, [element]) : undefined;
    state.unread ||= typeof styles !== "object" || styles === null;
    return String(call("CSSStyleDeclaration", "getPropertyValue", styles, name));
  };
  const alphaOf = (name: string): number => {
    const [, alpha = "1"] =
      /(?:\/ *|^rgba\((?:[^,]*,){3} *)([^)\s]+)\)$/.exec(styleOf(node, name)) ?? [];
    return Number(alpha);
  };
  const ink = inked ? Math.min(...["color", "-webkit-text-fill-color"].map(alphaOf)) : 1;
  const strength = line.reduce((so: number, one) => so * Number(styleOf(one, "opacity")), ink);
  const cut = (one: unknown) =>
    styleOf(one, "clip-path") !== "none" ||
    styleOf(one, "clip") !== "auto" ||
    styleOf(one, "mask-image") !== "none" ||
    styleOf(one, "filter").includes("opacity");
  const drawn = { opacityProperty: true, visibilityProperty: true };
  return {
    shown: call("Element", "checkVisibility", node, drawn) === true && !line.some(cut),
    strength,
  };
}

/** What stands around `node`, the first of `line`, and the words on it. */
function aroundOnPage(node: unknown, { kit, css, dialog, off, holding, line }: Asked): unknown {
  const { call, listOf, labelledBy, state } = kit;
  const is = (element: unknown, selector: string) =>
    call("Element", "matches", element, selector) === true;
  const around = line.slice(1);
  const labels = around.flatMap((each) => [
    call("Element", "getAttribute", each, "aria-label"),
    ...labelledBy(each).map((one) => call("Node", "textContent", one)),
  ]);
  const all = [node, ...listOf(call("Element", "querySelectorAll", node, "*"))];
  // A part with a shadow root of its own draws words that no text of the control holds.
  const inside = all.slice(1);
  state.unread ||= all.some((each) => (call("Element", "shadowRoot", each) ?? null) !== null);
  state.unread ||= inside.some((each) => is(each, holding));
  const own = [
    ...["alt", "title", "aria-label"].flatMap((name) =>
      inside.map((each) => call("Element", "getAttribute", each, name)),
    ),
    ...inside.map((each) => (is(each, "title") ? call("Node", "textContent", each) : "")),
    call("Element", "getAttribute", node, "title"),
    call("HTMLElement", "innerText", node),
    is(node, "input") ? call("HTMLInputElement", "value", node) : "",
    ...all.flatMap((each) => ["::before", "::after"].map((one) => css(each, one).words)),
  ];
  return {
    inForm: around.some((each) => is(each, "form")),
    inDialog: line.some((one) => is(one, dialog)),
    // What a group is switched off for, its buttons are too.
    off: line.some((one) => is(one, off)),
    labels: labels.filter((each) => typeof each === "string"),
    own: state.unread ? null : own.filter((each) => typeof each === "string"),
  };
}

/** What stands around `element`, a control whose own colour counts when `inked` or a frame. */
async function aroundOf(element: ElementHandle, inked: boolean) {
  const kit = await element.evaluateHandle(kitOnPage);
  const held: { dispose(): Promise<void> }[] = [kit];
  try {
    const css = await element.evaluateHandle(cssOnPage, kit);
    held.push(css);
    const line = await element.evaluateHandle(lineOnPage, kit);
    held.push(line);
    // Read first, as a style the page keeps back leaves the words unread too.
    const sight = readSight(await element.evaluate(sightOnPage, { kit, line, inked }));
    const asked = { kit, css, line, dialog: DIALOG, off: OFF, holding: HOLDS };
    return { ...sight, ...readAround(await element.evaluate(aroundOnPage, asked)) };
  } finally {
    await Promise.all(held.map((handle) => handle.dispose()));
  }
}

/** What stands around each frame that holds `element`, the innermost first. */
async function aroundFrames(
  element: ElementHandle,
): Promise<Awaited<ReturnType<typeof aroundOf>>[]> {
  const found: Awaited<ReturnType<typeof aroundOf>>[] = [];
  for (
    let frame = await element.ownerFrame();
    frame !== null && frame.parentFrame() !== null;
    frame = frame.parentFrame()
  ) {
    const holder = await frame.frameElement();
    try {
      found.push(await aroundOf(holder, false));
    } finally {
      await holder.dispose();
    }
  }
  return found;
}

/**
 * What the guard reads of `element` for a turn that looks for jobs, past what every act reads. It
 * moves nothing on the page, so `shows` holds the words on the control itself alone (drawnAtFile).
 */
export async function moreOnPage(
  element: ElementHandle,
): Promise<
  Pick<MoreControl, "inForm" | "inDialog" | "off" | "visible" | "afterList" | "labels" | "shows">
> {
  const stands = await aroundOf(element, true);
  const all = [stands, ...(await aroundFrames(element))];
  const strength = all.reduce((so, one) => so * one.strength, 1);
  const unread = all.some(({ own }) => own === null);
  return {
    labels: stands.labels,
    afterList: await isAfterList(element),
    off: all.some(({ off }) => off),
    visible: all.every(({ shown }) => shown) && strength >= FAINTEST,
    inForm: all.some(({ inForm }) => inForm),
    inDialog: all.some(({ inDialog }) => inDialog),
    shows: unread ? "unread" : (stands.own ?? []),
  };
}
