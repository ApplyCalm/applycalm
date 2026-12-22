// Tells a radio button or a box that its own label or drawing covers, which tick.ts turns on, from
// one under a notice, a dialog or another control, which stays as it is. A change here is the
// owner's to read line by line (AGENTS.md, rule 28).
import { Schema } from "effect";
import type { ElementHandle, JSHandle } from "playwright-core";
import { type Kit, kitOnPage } from "./written.ts";

// What a person can use by itself. A drawing holds none, and a wrapper that holds one more than the
// input is not only the input's.
const USED =
  "a, button, input:not([type=hidden i]), select, textarea, label, iframe, object, embed, summary, [tabindex], [contenteditable], [role=button i], [role=link i], [role=checkbox i], [role=radio i], [role=switch i]";
// What a page puts over all it shows.
const OVER_ALL =
  'dialog, [popover], [role="dialog" i], [role="alertdialog" i], [aria-modal="true" i]';
// What holds more than one question, whatever stands in it now.
const WHOLE = "html, body, main, form";

/** A point of a frame's window. */
interface At {
  readonly x: number;
  readonly y: number;
}

const Cover = Schema.Struct({
  /** What a press at the input's middle reaches: the input, its own label or drawing, or another. */
  by: Schema.Literals(["none", "own", "other"]),
  x: Schema.Number,
  y: Schema.Number,
  /** The words of each of its labels, and of what is drawn over it. */
  drawn: Schema.Array(Schema.String),
});
// What the page's own code answers is parsed.
const readCover = Schema.decodeUnknownSync(Cover);
const readAt = Schema.decodeUnknownSync(
  Schema.NullOr(Schema.Struct({ x: Schema.Number, y: Schema.Number })),
);

/** Finds what of the page is at a point. */
interface Points {
  readonly boxOf: (element: unknown) => At & { readonly width: number; readonly height: number };
  readonly middleOf: (element: unknown) => At;
  /** The element a press at `at` reaches in the document or shadow root that holds `beside`. */
  readonly reached: (at: At, beside: unknown) => unknown;
  /** Whether `element` keeps a place of its own over the page as the page scrolls. */
  readonly stays: (element: unknown) => boolean;
}

function pointsOnPage(kit: Kit): Points {
  const { call } = kit;
  const boxOf = (element: unknown) => {
    const box = call("Element", "getBoundingClientRect", element);
    const [x = 0, y = 0, width = 0, height = 0] = ["x", "y", "width", "height"].map((name) =>
      typeof box === "object" && box !== null ? Number(Reflect.get(box, name)) : 0,
    );
    return { x, y, width, height };
  };
  const middleOf = (element: unknown) => {
    const { x, y, width, height } = boxOf(element);
    return { x: x + width / 2, y: y + height / 2 };
  };
  const reached = ({ x, y }: At, beside: unknown): unknown => {
    const root = call("Node", "getRootNode", beside);
    const kind = call("Node", "nodeType", root) === 11 ? "ShadowRoot" : "Document";
    return call(kind, "elementFromPoint", root, x, y) ?? null;
  };
  const stays = (element: unknown) => {
    const computed: unknown = Reflect.get(globalThis, "getComputedStyle");
    const styles: unknown =
      typeof computed === "function" ? Reflect.apply(computed, globalThis, [element]) : undefined;
    const position = call("CSSStyleDeclaration", "getPropertyValue", styles, "position");
    return position !== "static" && position !== "relative" && position !== "absolute";
  };
  return { boxOf, middleOf, reached, stays };
}

interface Asked {
  readonly kit: Kit;
  readonly points: Points;
  readonly used: string;
  readonly overAll: string;
  readonly whole: string;
  /** Whether the input goes to the middle of the window first. */
  readonly centred: boolean;
}

/** What covers `input`, the point of it or of its label that shows so, and the words drawn there. */
function coverOnPage(input: unknown, { kit, points, used, overAll, whole, centred }: Asked) {
  const { call, listOf, state } = kit;
  const show = (element: unknown, block: string) =>
    call("Element", "scrollIntoView", element, { block, behavior: "instant" });
  if (centred) show(input, "center");
  const is = (element: unknown, selector: string) =>
    call("Element", "matches", element, selector) === true;
  const holds = (outer: unknown, inner: unknown) => call("Node", "contains", outer, inner) === true;
  const labels = listOf(call("HTMLInputElement", "labels", input));
  const inLabel = (element: unknown) => labels.some((label) => holds(label, element));
  // The page's own look of the input stands beside it, in a wrapper that holds no other control.
  const drawingOf = (over: unknown): unknown => {
    let [at, look]: unknown[] = [over, over];
    while (at !== null && at !== undefined && !holds(at, input)) {
      const shadow = call("Element", "shadowRoot", at) ?? null;
      if (points.stays(at) || is(at, overAll) || shadow !== null) return undefined;
      [at, look] = [call("Node", "parentElement", at), at];
    }
    if (at === null || at === undefined || is(at, whole)) return undefined;
    const inside = listOf(call("Element", "querySelectorAll", at, used));
    return inside.every((each) => each === input || inLabel(each)) ? look : undefined;
  };
  const middle = points.middleOf(input);
  const over = points.reached(middle, input);
  const answer = (by: "none" | "own" | "other", at = middle, looks = labels) => {
    // A drawing may be a picture, which has no inner text.
    const said = looks.map((each) =>
      is(each, "svg") ? call("Node", "textContent", each) : call("HTMLElement", "innerText", each),
    );
    return { by: state.unread ? "other" : by, ...at, drawn: said };
  };
  if (over === input) return answer("none");
  // A point outside the window is over nothing, and one the shadow root lacks is under another.
  const outside = points.reached(middle, call("Node", "ownerDocument", input)) === null;
  if ((over === null && !outside) || is(input, ":disabled")) return answer("other");
  if (inLabel(over)) return answer("own");
  if (over !== null && !holds(over, input)) {
    const look = drawingOf(over);
    return look === undefined ? answer("other") : answer("own", middle, [...labels, look]);
  }
  // Nothing covers an input cut to a point or put off the window. Its label stands for it.
  for (const label of labels) {
    show(label, centred ? "center" : "nearest");
    const at = points.middleOf(label);
    const seen = { opacityProperty: true, visibilityProperty: true };
    if (call("Element", "checkVisibility", label, seen) !== true) continue;
    if (inLabel(points.reached(at, input))) return answer("own", at);
  }
  return answer("other");
}

/** The point of the frame's window that shows `at` of the frame `holder` holds, unless it is covered. */
function throughOnPage(
  holder: unknown,
  { kit, points, at }: Pick<Asked, "kit" | "points"> & { at: At },
) {
  const { x, y } = points.boxOf(holder);
  const [across, down] = ["clientLeft", "clientTop"].map((name) =>
    Number(kit.call("Element", name, holder)),
  );
  const shown = { x: x + (across ?? 0) + at.x, y: y + (down ?? 0) + at.y };
  return points.reached(shown, holder) === holder && !kit.state.unread ? shown : null;
}

/** Runs `use` with what `element`'s own window is asked by, and lets it go after. */
async function asking<A>(
  element: ElementHandle,
  use: (tools: { kit: JSHandle<Kit>; points: JSHandle<Points> }) => Promise<A>,
): Promise<A> {
  const kit = await element.evaluateHandle(kitOnPage);
  try {
    const points = await kit.evaluateHandle(pointsOnPage);
    try {
      return await use({ kit, points });
    } finally {
      await points.dispose();
    }
  } finally {
    await kit.dispose();
  }
}

/** Whether every frame around `element` shows its point `at`, with nothing of an outer page over it. */
async function throughFrames(element: ElementHandle, at: At): Promise<boolean> {
  let shown: At | null = at;
  let frame = await element.ownerFrame();
  while (frame !== null && frame.parentFrame() !== null) {
    const inner: At = shown;
    const holder = await frame.frameElement();
    try {
      shown = readAt(
        await asking(holder, (tools) => holder.evaluate(throughOnPage, { ...tools, at: inner })),
      );
    } finally {
      await holder.dispose();
    }
    if (shown === null) return false;
    frame = frame.parentFrame();
  }
  return true;
}

/**
 * The words a person sees over `input`, a radio button or a box the page shows, when it takes no
 * press as its own label or drawing covers it, or its label stands for it, and nothing otherwise.
 * It scrolls the input into view, as only what is on the screen can be asked.
 */
export async function drawnOver(
  input: ElementHandle,
  wait: { readonly timeout: number; readonly signal: AbortSignal },
): Promise<readonly string[] | undefined> {
  await input.scrollIntoViewIfNeeded(wait);
  const asked = { used: USED, overAll: OVER_ALL, whole: WHOLE };
  const look = async (centred: boolean) =>
    readCover(
      await asking(input, (tools) => input.evaluate(coverOnPage, { ...tools, ...asked, centred })),
    );
  let cover = await look(false);
  // A bar the page keeps at an edge of the window may stand over it there, and not in the middle.
  if (cover.by === "other") cover = await look(true);
  return cover.by === "own" && (await throughFrames(input, cover)) ? cover.drawn : undefined;
}
