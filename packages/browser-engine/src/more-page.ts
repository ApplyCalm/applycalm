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
const OFF = ':disabled, [aria-disabled="true" i]';

const Around = Schema.Struct({
  inForm: Schema.Boolean,
  inDialog: Schema.Boolean,
  off: Schema.Boolean,
  visible: Schema.Boolean,
  labels: Schema.Array(Schema.String),
  /** The words on the control itself, or null when the page kept some part from being read. */
  own: Schema.NullOr(Schema.Array(Schema.String)),
});
// What the page's own code answers is parsed.
const readAround = Schema.decodeUnknownSync(Around);

interface Asked {
  readonly kit: Kit;
  readonly css: Css;
  readonly dialog: string;
  readonly off: string;
  readonly faintest: number;
}

/** What stands around `node`, through slots and out of shadow roots, and the words on it. */
function aroundOnPage(node: unknown, { kit, css, dialog, off, faintest }: Asked): unknown {
  const { call, listOf, labelledBy, state } = kit;
  const is = (element: unknown, selector: string) =>
    call("Element", "matches", element, selector) === true;
  const outOf = (element: unknown): unknown => {
    const root = call("Node", "getRootNode", element);
    const host = call("Node", "nodeType", root) === 11 ? call("ShadowRoot", "host", root) : null;
    const slot = call("Element", "assignedSlot", element);
    return slot ?? call("Node", "parentElement", element) ?? host;
  };
  const styleOf = (element: unknown, name: string): string => {
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    const styles: unknown =
      typeof computed === "function" ? Reflect.apply(computed, globalThis, [element]) : undefined;
    state.unread ||= typeof styles !== "object" || styles === null;
    return String(call("CSSStyleDeclaration", "getPropertyValue", styles, name));
  };
  const around: unknown[] = [];
  for (let at = outOf(node); at !== null && at !== undefined && !state.unread; at = outOf(at)) {
    kit.charge(1);
    around.push(at);
  }
  const labels = around.flatMap((each) => [
    call("Element", "getAttribute", each, "aria-label"),
    ...labelledBy(each).map((one) => call("Node", "textContent", one)),
  ]);
  const all = [node, ...listOf(call("Element", "querySelectorAll", node, "*"))];
  // A part with a shadow root of its own draws words that no text of the control holds.
  state.unread ||= all.some((each) => (call("Element", "shadowRoot", each) ?? null) !== null);
  const own = [
    call("HTMLElement", "innerText", node),
    is(node, "input") ? call("HTMLInputElement", "value", node) : "",
    ...all.flatMap((each) => ["::before", "::after"].map((one) => css(each, one).words)),
  ];
  const line = [node, ...around];
  const strength = line.reduce((so: number, one) => so * Number(styleOf(one, "opacity")), 1);
  const cut = (one: unknown) =>
    styleOf(one, "clip-path") !== "none" ||
    styleOf(one, "clip") !== "auto" ||
    styleOf(one, "mask-image") !== "none" ||
    styleOf(one, "filter").includes("opacity");
  const drawn = { opacityProperty: true, visibilityProperty: true };
  return {
    // Words of a colour that lets all through show nothing either.
    visible:
      call("Element", "checkVisibility", node, drawn) === true &&
      strength >= faintest &&
      !line.some(cut) &&
      !/^rgba\(.*, 0\)$/.test(styleOf(node, "color")),
    inForm: around.some((each) => is(each, "form")),
    inDialog: line.some((one) => is(one, dialog)),
    // What a group is switched off for, its buttons are too.
    off: line.some((one) => is(one, off)),
    labels: labels.filter((each) => typeof each === "string"),
    own: state.unread ? null : own.filter((each) => typeof each === "string"),
  };
}

async function aroundOf(element: ElementHandle): Promise<typeof Around.Type> {
  const kit = await element.evaluateHandle(kitOnPage);
  try {
    const css = await element.evaluateHandle(cssOnPage, kit);
    try {
      return readAround(
        await element.evaluate(aroundOnPage, {
          kit,
          css,
          dialog: DIALOG,
          off: OFF,
          faintest: FAINTEST,
        }),
      );
    } finally {
      await css.dispose();
    }
  } finally {
    await kit.dispose();
  }
}

/** What stands around each frame that holds `element`, the innermost first. */
async function aroundFrames(element: ElementHandle): Promise<(typeof Around.Type)[]> {
  const found: (typeof Around.Type)[] = [];
  for (
    let frame = await element.ownerFrame();
    frame !== null && frame.parentFrame() !== null;
    frame = frame.parentFrame()
  ) {
    const holder = await frame.frameElement();
    try {
      found.push(await aroundOf(holder));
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
  const stands = await aroundOf(element);
  const all = [stands, ...(await aroundFrames(element))];
  const unread = all.some(({ own }) => own === null);
  return {
    labels: stands.labels,
    afterList: await isAfterList(element),
    off: all.some(({ off }) => off),
    visible: all.every(({ visible }) => visible),
    inForm: all.some(({ inForm }) => inForm),
    inDialog: all.some(({ inDialog }) => inDialog),
    shows: unread ? "unread" : (stands.own ?? []),
  };
}
