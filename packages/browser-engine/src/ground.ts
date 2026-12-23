// What lies behind the ground a file field stands on, as a page lies behind its dialog. Only what is
// surely hidden there counts as unseen: whatever else is at the field may be what it says
// (ARCHITECTURE §4.4). A change here is the owner's to read line by line (AGENTS.md, rule 28).
import type { Kit } from "./written.ts";

/** A box on the page, from its first corner to its last. */
export interface Box {
  readonly x: number;
  readonly y: number;
  /** Where it ends across the window, and down it. */
  readonly toX: number;
  readonly toY: number;
}

/** Where on the page a field stands. */
export interface Place {
  /** The document and the shadow roots the field stands in. */
  readonly roots: readonly unknown[];
  /** Whether what the page draws of `element` is at the field. */
  readonly isThere: (element: unknown) => boolean;
  /** The elements around the field, from it outwards, what shows of it and the middle of that. */
  readonly around: ReadonlySet<unknown>;
  readonly shown: Box;
  readonly middle: readonly [number, number];
  readonly boxOf: (element: unknown) => Box;
  /** The element around another as the page shows them, out of a shadow root too. */
  readonly outOf: (element: unknown) => unknown;
  readonly styleOf: (element: unknown, name: string, pseudo?: string) => string;
}

interface Asked {
  readonly kit: Kit;
  readonly place: Place;
}

/**
 * The ground of the field: the first element around it that surely paints one colour, which nothing
 * shows through, under all that shows of the field. Null without one.
 */
export function groundOnPage(_field: unknown, { kit, place }: Asked): unknown {
  const { call, listOf } = kit;
  const { around, shown, boxOf, styleOf } = place;
  const outwards = [...around];
  const plain: readonly (readonly [string, string])[] = [
    ["opacity", "1"],
    ["filter", "none"],
    ["mask-image", "none"],
    ["-webkit-mask-box-image-source", "none"],
    ["mix-blend-mode", "normal"],
    ["clip-path", "none"],
    ["clip", "auto"],
    ["rotate", "none"],
    ["scale", "none"],
    ["zoom", "1"],
  ];
  // One moved is still a box, and one turned, stretched or seen from aside may be none.
  const isPlain = (one: unknown): boolean =>
    plain.every(([name, value]) => styleOf(one, name) === value) &&
    /^(none|matrix\(1, 0, 0, 1, [^)]*\))$/.test(styleOf(one, "transform"));
  const isBox = (one: unknown): boolean =>
    // The window itself takes the colour of these, and nothing lies behind it.
    !["html", "body"].includes(String(call("Element", "localName", one))) &&
    /^(block|flex|grid|flow-root|list-item|inline-(block|flex|grid))$/.test(
      styleOf(one, "display"),
    ) &&
    styleOf(one, "visibility") === "visible" &&
    listOf(call("Element", "getClientRects", one)).length === 1;
  const isSolid = (one: unknown): boolean => {
    const colour = styleOf(one, "background-color");
    // A colour that lets some through has a fourth part, or is written with a slash.
    return colour !== "" && !colour.startsWith("rgba(") && !colour.includes("/");
  };
  const edges = ["block-start", "block-end", "inline-start", "inline-end"];
  const corners = ["start-start", "start-end", "end-start", "end-end"];
  const isUnder = (one: unknown): boolean => {
    const box = boxOf(one);
    const clips = styleOf(one, "background-clip").split(/,\s*/);
    if (!clips.every((clip) => clip === "border-box" || clip === "padding-box")) return false;
    const widths = edges.map((edge) => Number.parseFloat(styleOf(one, `border-${edge}-width`)));
    const inset = clips.includes("padding-box") ? Math.max(...widths) : 0;
    const longest = Math.max(box.toX - box.x, box.toY - box.y);
    const radii = corners.flatMap((corner) =>
      styleOf(one, `border-${corner}-radius`)
        .split(" ")
        .map((each) => (Number.parseFloat(each) * (each.endsWith("%") ? longest : 100)) / 100),
    );
    // Half a pixel is lost in rounding. A side that is no number fails, as it compares with none.
    const isWithin = (acrossBy: number, downBy: number): boolean =>
      shown.x >= box.x + acrossBy - 0.5 &&
      shown.toX <= box.toX - acrossBy + 0.5 &&
      shown.y >= box.y + downBy - 0.5 &&
      shown.toY <= box.toY - downBy + 0.5;
    const round = Math.max(inset, ...radii);
    return isWithin(round, inset) || isWithin(inset, round);
  };
  const start = outwards.findIndex(
    (one, at) => isSolid(one) && isBox(one) && isUnder(one) && outwards.slice(at).every(isPlain),
  );
  return start < 0 ? null : outwards[start];
}

/** The elements a point at the middle of the field finds only behind the `ground`, in each root. */
export function behindOnPage(
  _field: unknown,
  { kit, place, ground }: Asked & { readonly ground: unknown },
): ReadonlySet<unknown> {
  const { call, listOf } = kit;
  // The ground in its own root, and in each root around that one what holds it.
  const holders = new Map<unknown, unknown>();
  for (let at = ground; at !== null && at !== undefined;) {
    const root = call("Node", "getRootNode", at);
    holders.set(root, at);
    at = call("Node", "nodeType", root) === 11 ? call("ShadowRoot", "host", root) : null;
  }
  const found = [...holders].map(([root, holder]) => {
    const kind = call("Node", "nodeType", root) === 11 ? "ShadowRoot" : "Document";
    const all = listOf(call(kind, "elementsFromPoint", root, ...place.middle));
    // What holds the ground can hold what lies over it too, so its last place counts.
    return { holder, all, at: all.lastIndexOf(holder) };
  });
  // A ground no point finds says nothing of the order of what is found.
  if (found.some(({ holder, at }) => holder === ground && at < 0)) return new Set();
  const over = new Set(found.flatMap(({ all, at }) => (at < 0 ? all : all.slice(0, at))));
  const under = found.flatMap(({ all, at }) => (at < 0 ? [] : all.slice(at + 1)));
  return new Set(under.filter((one) => !over.has(one)));
}

/** Tells which elements are surely hidden behind the `ground` of the field, if it has one. */
export function hiddenOnPage(
  _field: unknown,
  asked: Asked & { readonly ground: unknown; readonly behind: ReadonlySet<unknown> },
): (element: unknown) => boolean {
  const { kit, place, ground, behind } = asked;
  const { call } = kit;
  const { around, outOf, styleOf } = place;
  const outwards = [...around];
  const start = outwards.indexOf(ground);
  /** The elements from `element` outwards, up to the first that is the ground or around it. */
  const pathOf = (element: unknown): unknown[] => {
    const path: unknown[] = [];
    for (let at = element; at !== null && at !== undefined && !kit.state.unread; at = outOf(at)) {
      if (outwards.indexOf(at) >= start) return [...path, at];
      path.push(at);
    }
    return [];
  };
  // What the browser lays over the whole page, as a modal dialog.
  const isTop = (one: unknown): boolean =>
    call("Element", "matches", one, ":modal, :popover-open, :fullscreen") === true;
  const levelOf = (one: unknown): number => Number.parseInt(styleOf(one, "z-index"), 10) || 0;
  const isPlaced = (one: unknown): boolean => styleOf(one, "position") !== "static";
  // Words painted before or after an element can stand over the ground when it does not.
  const paintsOver = (one: unknown): boolean =>
    ["::before", "::after"].some(
      (each) =>
        !["", "none", "normal", '""'].includes(styleOf(one, "content", each)) &&
        styleOf(one, "position", each) !== "static",
    );
  /** Whether the page paints all of `path` before `over`, the ground and what is around it. */
  const isBefore = (path: readonly unknown[], over: readonly unknown[]): boolean => {
    const [outer, last] = [over.at(-1), path.at(-1)];
    const levels = over.map(levelOf);
    const level = isPlaced(outer) && levelOf(outer) > 0 ? levelOf(outer) : Math.min(0, ...levels);
    const comesFirst = Number(call("Node", "compareDocumentPosition", last, outer)) === 4;
    const inOrder = styleOf(last, "order") === styleOf(outer, "order");
    return comesFirst && inOrder && Math.max(0, ...path.map(levelOf)) <= level;
  };
  return (element) => {
    if (start < 0 || around.has(element)) return false;
    const path = pathOf(element);
    const shared = path.pop();
    if (shared === undefined || shared === ground) return false;
    const over = outwards.slice(start, outwards.indexOf(shared));
    if (path.some(isTop)) return false;
    if (over.some(isTop)) return true;
    // Without a place of its own the ground is painted before the words of what lies around it.
    if (!over.some(isPlaced) || paintsOver(element)) return false;
    return behind.has(element) || isBefore(path, over);
  };
}
