// What the design review reads from a page: every element drawn, as a flat tree. `seen` runs inside
// the page through page.evaluate, so it uses nothing from this module's scope. `drawnFrom` reads
// what it returns as a designer would, and design.ts judges that.
import type { Box } from "./page-facts.ts";

/** What the page tells of one element it draws. */
export interface Seen {
  readonly parent: number;
  readonly tag: string;
  readonly role: string;
  readonly part: string;
  readonly label: string;
  /** The tags of its children, joined. */
  readonly children: string;
  readonly box: Box;
  /** The boxes of its own first text, one for each direction the text runs in. */
  readonly pieces: readonly Box[];
  readonly tabbable: boolean;
  readonly current: boolean;
  /** Whether a rule of the page fills it, or gives it a shadow, under the pointer. */
  readonly hovered: boolean;
  /** The computed styles a designer looks at, by property name, as it is at rest. */
  readonly style: Readonly<Record<string, string>>;
}

/** One element the page draws, with what a designer looks at: its edges, fill, corners and space. */
export interface Drawn {
  readonly parent: number;
  readonly name: string;
  /** Elements of one kind share it: their tag, role, part and the tags of their children. */
  readonly kind: string;
  readonly box: Box;
  readonly rtl: boolean;
  /** The left and right of its own first line of text, or null when it has none or centres it. */
  readonly line: readonly [number, number] | null;
  /** The top and bottom of its own first line of text, centred or not, or null when it has none. */
  readonly band: readonly [number, number] | null;
  /** The side it pushes what it holds to, as the person's message in the feed; "" for none. */
  readonly pushes: "" | "left" | "right";
  /** Where its parent's column sets it across: at the centre, at the end, or "" stretched or at the start. */
  readonly sits: "" | "centre" | "end";
  readonly icon: boolean;
  /** Top, right, bottom and left: each border's width, 0 when it does not show. */
  readonly borders: readonly number[];
  /** Top, right, bottom and left: each border's colour. */
  readonly borderColours: readonly string[];
  readonly fill: string;
  readonly shadow: boolean;
  /** The largest of its corners. */
  readonly radius: number;
  /** Each corner's radius across and down: top left, top right, bottom right, bottom left. */
  readonly corners: readonly number[];
  readonly padding: readonly number[];
  /** The space between its rows, and between its columns. */
  readonly gap: number;
  readonly columnGap: number;
  readonly control: "" | "button" | "field";
  /** Whether it, or a child of its own, is the one chosen, as the open row of a list. */
  readonly current: boolean;
  /** Whether it, or a child of its own, is chosen, so its fill may be a highlight. */
  readonly lit: boolean;
  /** Whether it fills, or casts a shadow, under the pointer. */
  readonly drawsOnHover: boolean;
  readonly clips: boolean;
  readonly floats: boolean;
}

const SIDES = ["top", "right", "bottom", "left"] as const;
const CORNERS = ["top-left", "top-right", "bottom-right", "bottom-left"] as const;

/** The computed styles a designer looks at, which `seen` reads of each element. */
export const LOOKED_AT = [
  "direction",
  "text-align",
  "display",
  "flex-direction",
  "justify-content",
  "justify-items",
  "justify-self",
  "align-items",
  "align-self",
  "background-color",
  "box-shadow",
  ...CORNERS.map((corner) => `border-${corner}-radius`),
  "row-gap",
  "column-gap",
  "position",
  "overflow",
  ...SIDES.flatMap((side) => [`border-${side}-style`, `border-${side}-color`]),
  ...SIDES.flatMap((side) => [`border-${side}-width`, `padding-${side}`]),
];

/** What `seen` reads: the styles a designer looks at, and the rules that draw under the pointer. */
export interface Look {
  readonly properties: readonly string[];
  readonly hovers: readonly string[];
}

/**
 * In the page: the selectors, without their :hover, of the rules that fill an element or give it
 * a shadow under the pointer.
 */
export function hoverRules(): string[] {
  const found: string[] = [];
  const walk = (rules: CSSRuleList): void => {
    for (const rule of rules) {
      if (rule instanceof CSSGroupingRule) walk(rule.cssRules);
      if (!(rule instanceof CSSStyleRule) || !rule.selectorText.includes(":hover")) continue;
      const fill = rule.style.backgroundColor;
      const draws = (fill !== "" && fill !== "transparent") || rule.style.boxShadow !== "";
      const plain = rule.selectorText.replaceAll(":hover", "");
      // A nested rule's selector is read against its parent's, which this does not follow.
      if (draws && !plain.includes("&") && CSS.supports(`selector(${plain})`)) found.push(plain);
    }
  };
  for (const sheet of document.styleSheets) walk(sheet.cssRules);
  return found;
}

/** Every element of the body that shows, parents before their children, with what `look` reads. */
export function seen({ properties, hovers }: Look): Seen[] {
  const all: Seen[] = [];
  const indexOf = new Map<Element, number>();
  const current =
    '[aria-current]:not([aria-current="false"]), [aria-selected="true"], [aria-checked="true"], [data-checked]';
  for (const element of [document.body, ...document.body.querySelectorAll("*")]) {
    // A drawn picture and a site's own page lay out their own parts, by others' rules.
    if (element.parentElement?.closest('svg, [role="img"], [data-site]')) continue;
    const rect = element.getBoundingClientRect();
    if (!element.checkVisibility() || rect.width < 2 || rect.height < 2) continue;
    // The pointer and the focus light an element up, and a copy without them shows it at rest. The
    // copy is gone before the page paints again.
    const lit = element !== document.body && element.matches(":hover, :focus, :focus-within");
    const copy = lit ? element.cloneNode(false) : null;
    if (copy instanceof Element) element.after(copy);
    const style = getComputedStyle(copy instanceof Element ? copy : element);
    const values = Object.fromEntries(
      properties.map((name) => [name, style.getPropertyValue(name)]),
    );
    if (copy instanceof Element) copy.remove();
    // A body with no fill of its own shows the page's, which the root element sets.
    if (element === document.body && style.backgroundColor === "rgba(0, 0, 0, 0)")
      values["background-color"] = getComputedStyle(document.documentElement).backgroundColor;
    let up = element.parentElement;
    while (up !== null && !indexOf.has(up)) up = up.parentElement;
    indexOf.set(element, all.length);
    const text = [...element.childNodes].find(
      (child) => child.nodeType === Node.TEXT_NODE && (child.textContent ?? "").trim() !== "",
    );
    const range = document.createRange();
    if (text !== undefined) range.selectNodeContents(text);
    const near = [element, ...element.children];
    all.push({
      parent: up === null ? -1 : (indexOf.get(up) ?? -1),
      tag: element.tagName.toLowerCase(),
      role: element.getAttribute("role") ?? "",
      part: element.getAttribute("data-part") ?? "",
      label: (element.getAttribute("aria-label") ?? element.textContent ?? "").trim().slice(0, 28),
      children: [...element.children].map((child) => child.tagName).join(),
      box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      pieces: [...(text === undefined ? [] : range.getClientRects())].map((piece) => ({
        x: piece.x,
        y: piece.y,
        width: piece.width,
        height: piece.height,
      })),
      tabbable: element.hasAttribute("tabindex"),
      current: near.some((one) => one.matches(current)),
      hovered: hovers.some((selector) => element.matches(selector)),
      style: values,
    });
  }
  return all;
}

const FIELD = /^(input|textarea|select)$/;
const FIELD_ROLE = /^(textbox|combobox)$/;
const BUTTON = /^(button|a|label|summary)$/;
const BUTTON_ROLE = /^(button|link|menuitem|menuitemradio|tab|radio|checkbox|switch|option)$/;

const px = (value: string | undefined) => Number.parseFloat(value ?? "") || 0;

/** How `style` places what it holds across the line it reads along. */
function across(style: Seen["style"]): string {
  const display = style["display"] ?? "";
  if (display.includes("grid"))
    return `${style["justify-content"] ?? ""} ${style["justify-items"] ?? ""}`;
  // A column of flex places its items across by align-items, which stretches them by default.
  if (!display.includes("flex") || (style["flex-direction"] ?? "").startsWith("column")) return "";
  return style["justify-content"] ?? "";
}

/**
 * The side `style` pushes what it holds to. It is told as a side, not as an end, because text in
 * the other language takes its own direction and still sits at the start edge of its column.
 */
function pushes(style: Seen["style"]): Drawn["pushes"] {
  const align = style["text-align"] ?? "";
  if (align === "left" || align === "right") return align;
  if (align !== "end" && !across(style).includes("end")) return "";
  return style["direction"] === "rtl" ? "left" : "right";
}

/** The left and right of the first line of `one`'s own text, cut to its box as text cut to fit is. */
function lineOf(one: Seen): readonly [number, number] | null {
  const first = one.pieces[0];
  const centred = one.style["text-align"] === "center" || across(one.style).includes("center");
  if (first === undefined || centred) return null;
  const line = one.pieces.filter((piece) => Math.abs(piece.y - first.y) < first.height / 2);
  return [
    Math.max(one.box.x, Math.min(...line.map((piece) => piece.x))),
    Math.min(one.box.x + one.box.width, Math.max(...line.map((piece) => piece.x + piece.width))),
  ];
}

/** The width of the border on `side`, 0 when it has no style or a colour that lets all through. */
function borderOf(style: Seen["style"], side: (typeof SIDES)[number]): number {
  const colour = style[`border-${side}-color`] ?? "";
  if (style[`border-${side}-style`] === "none" || /rgba\(.*, 0\)$|transparent/.test(colour))
    return 0;
  return px(style[`border-${side}-width`]);
}

function controlOf(one: Seen): Drawn["control"] {
  if (FIELD.test(one.tag) || FIELD_ROLE.test(one.role)) return "field";
  return BUTTON.test(one.tag) || one.tabbable || BUTTON_ROLE.test(one.role) ? "button" : "";
}

/**
 * Where the column `parent` lays out sets `one` across it: at its centre, at its end, or "" when it
 * stretches `one` or sets it at its start.
 */
function sitsIn(one: Seen, parent: Seen | undefined): Drawn["sits"] {
  if (parent === undefined) return "";
  const display = parent.style["display"] ?? "";
  // An item's own placing, unless it leaves that to what its parent sets for every item.
  const own = (self: string, items: string) =>
    /^(auto|normal|)$/.test(one.style[self] ?? "")
      ? (parent.style[items] ?? "")
      : (one.style[self] ?? "");
  let place = "";
  if (display.includes("flex") && (parent.style["flex-direction"] ?? "").startsWith("column"))
    place = own("align-self", "align-items");
  else if (display.includes("grid")) place = own("justify-self", "justify-items");
  else if ((one.style["display"] ?? "").startsWith("inline"))
    place = parent.style["text-align"] ?? "";
  if (place.includes("center")) return "centre";
  const end = parent.style["direction"] === "rtl" ? "left" : "right";
  return place.endsWith("end") || place === end ? "end" : "";
}

/** What a designer reads of each element `all` tells of. */
export function drawnFrom(all: readonly Seen[]): Drawn[] {
  return all.map((one) => drawnOf(one, all[one.parent]));
}

function drawnOf(one: Seen, parent: Seen | undefined): Drawn {
  const control = controlOf(one);
  // A corner rounder one way than the other has two radii, as "6px 7px".
  const corners = CORNERS.flatMap((corner) =>
    (one.style[`border-${corner}-radius`] ?? "").split(" ").map(px),
  );
  return {
    parent: one.parent,
    name: `${one.tag}${one.part === "" ? "" : `[data-part=${one.part}]`} "${one.label}"`,
    kind: `${one.tag}|${one.role}|${one.part}|${one.children}`,
    box: one.box,
    rtl: one.style["direction"] === "rtl",
    line: lineOf(one),
    band:
      one.pieces[0] === undefined
        ? null
        : [one.pieces[0].y, one.pieces[0].y + one.pieces[0].height],
    pushes: pushes(one.style),
    sits: sitsIn(one, parent),
    icon: one.tag === "svg" || one.tag === "img",
    borders: SIDES.map((side) => borderOf(one.style, side)),
    borderColours: SIDES.map((side) => one.style[`border-${side}-color`] ?? ""),
    fill: one.style["background-color"] ?? "",
    shadow: (one.style["box-shadow"] ?? "none") !== "none",
    radius: Math.max(...corners),
    corners,
    padding: SIDES.map((side) => px(one.style[`padding-${side}`])),
    gap: px(one.style["row-gap"]),
    columnGap: px(one.style["column-gap"]),
    control,
    current: one.current,
    lit: one.current,
    drawsOnHover: one.hovered,
    clips: (one.style["overflow"] ?? "visible") !== "visible",
    // A part that sticks as its column scrolls still sits in that column.
    floats: /^(fixed|absolute)$/.test(one.style["position"] ?? ""),
  };
}
