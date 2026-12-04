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
  readonly lit: boolean;
  /** The computed styles a designer looks at, by property name. */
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
  readonly icon: boolean;
  /** Top, right, bottom and left: each border's width, 0 when it does not show. */
  readonly borders: readonly number[];
  readonly borderColour: string;
  readonly fill: string;
  readonly shadow: boolean;
  readonly radius: number;
  readonly padding: readonly number[];
  readonly gap: number;
  readonly control: "" | "button" | "field";
  /** Whether it, or a child of its own, is the one chosen, as the open row of a list. */
  readonly current: boolean;
  /** Whether it is chosen, under the pointer or focused, so a fill it shows may be a highlight. */
  readonly lit: boolean;
  readonly clips: boolean;
  readonly floats: boolean;
}

/** Every element of the body that shows, parents before their children. */
export function seen(): Seen[] {
  const all: Seen[] = [];
  const indexOf = new Map<Element, number>();
  const sides = ["top", "right", "bottom", "left"];
  const properties = [
    "direction",
    "text-align",
    "display",
    "justify-content",
    "justify-items",
    "background-color",
    "box-shadow",
    "border-top-left-radius",
    "row-gap",
    "position",
    "overflow",
    ...sides.flatMap((side) => [`border-${side}-style`, `border-${side}-color`]),
    ...sides.flatMap((side) => [`border-${side}-width`, `padding-${side}`]),
  ];
  const current =
    '[aria-current]:not([aria-current="false"]), [aria-selected="true"], [aria-checked="true"], [data-checked]';
  for (const element of [document.body, ...document.body.querySelectorAll("*")]) {
    // A drawn picture and a site's own page lay out their own parts, by others' rules.
    if (element.parentElement?.closest('svg, [role="img"], [data-part="page"]')) continue;
    const rect = element.getBoundingClientRect();
    if (!element.checkVisibility() || rect.width < 2 || rect.height < 2) continue;
    const style = getComputedStyle(element);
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
      lit: near.some((one) => one.matches(`${current}, :hover, :focus-visible`)),
      style: Object.fromEntries(properties.map((name) => [name, style.getPropertyValue(name)])),
    });
  }
  return all;
}

const SIDES = ["top", "right", "bottom", "left"] as const;
const FIELD = /^(input|textarea|select)$/;
const FIELD_ROLE = /^(textbox|combobox)$/;
const BUTTON = /^(button|a|label|summary)$/;
const BUTTON_ROLE = /^(button|link|menuitem|menuitemradio|tab|radio|checkbox|switch|option)$/;

const px = (value: string | undefined) => Number.parseFloat(value ?? "") || 0;

/** Whether `style` centres its text, so the text starts wherever its width puts it. */
function centres(style: Seen["style"]): boolean {
  if (style["text-align"] === "center") return true;
  const centring = `${style["justify-content"] ?? ""} ${style["justify-items"] ?? ""}`;
  return /flex|grid/.test(style["display"] ?? "") && centring.includes("center");
}

/** The left and right of the first line of `one`'s own text, cut to its box as text cut to fit is. */
function lineOf(one: Seen): readonly [number, number] | null {
  const first = one.pieces[0];
  if (first === undefined || centres(one.style)) return null;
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

/** What a designer reads of each element `all` tells of. */
export function drawnFrom(all: readonly Seen[]): Drawn[] {
  return all.map((one) => ({
    parent: one.parent,
    name: `${one.tag}${one.part === "" ? "" : `[data-part=${one.part}]`} "${one.label}"`,
    kind: `${one.tag}|${one.role}|${one.part}|${one.children}`,
    box: one.box,
    rtl: one.style["direction"] === "rtl",
    line: lineOf(one),
    icon: one.tag === "svg" || one.tag === "img",
    borders: SIDES.map((side) => borderOf(one.style, side)),
    borderColour: one.style["border-top-color"] ?? "",
    fill: one.style["background-color"] ?? "",
    shadow: (one.style["box-shadow"] ?? "none") !== "none",
    radius: px(one.style["border-top-left-radius"]),
    padding: SIDES.map((side) => px(one.style[`padding-${side}`])),
    gap: px(one.style["row-gap"]),
    control: controlOf(one),
    current: one.current,
    lit: one.lit,
    clips: (one.style["overflow"] ?? "visible") !== "visible",
    floats: /^(fixed|absolute|sticky)$/.test(one.style["position"] ?? ""),
  }));
}
