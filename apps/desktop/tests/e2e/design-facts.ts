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
  /** Whether the pointer is over it, or it has the keyboard's focus, or a child of its own does. */
  readonly pointed: boolean;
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
  /** The side it pushes what it holds to, as the person's message in the feed; "" for none. */
  readonly pushes: "" | "left" | "right";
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
  /** Whether it is chosen, or a control under the pointer or focused, so its fill may be a highlight. */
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
    "flex-direction",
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
      pointed: near.some((one) => one.matches(":hover, :focus-visible")),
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

/** What a designer reads of each element `all` tells of. */
export function drawnFrom(all: readonly Seen[]): Drawn[] {
  return all.map((one) => drawnOf(one));
}

function drawnOf(one: Seen): Drawn {
  const control = controlOf(one);
  return {
    parent: one.parent,
    name: `${one.tag}${one.part === "" ? "" : `[data-part=${one.part}]`} "${one.label}"`,
    kind: `${one.tag}|${one.role}|${one.part}|${one.children}`,
    box: one.box,
    rtl: one.style["direction"] === "rtl",
    line: lineOf(one),
    pushes: pushes(one.style),
    icon: one.tag === "svg" || one.tag === "img",
    borders: SIDES.map((side) => borderOf(one.style, side)),
    borderColour: one.style["border-top-color"] ?? "",
    fill: one.style["background-color"] ?? "",
    shadow: (one.style["box-shadow"] ?? "none") !== "none",
    radius: px(one.style["border-top-left-radius"]),
    padding: SIDES.map((side) => px(one.style[`padding-${side}`])),
    gap: px(one.style["row-gap"]),
    control,
    current: one.current,
    // Every block the pointer is over matches :hover, so only a control lights up under it.
    lit: one.current || (one.pointed && control !== ""),
    clips: (one.style["overflow"] ?? "visible") !== "visible",
    floats: /^(fixed|absolute|sticky)$/.test(one.style["position"] ?? ""),
  };
}
