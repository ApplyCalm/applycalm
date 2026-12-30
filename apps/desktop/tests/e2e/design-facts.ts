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
  /** Whether it is switched off, so a press does nothing. */
  readonly disabled: boolean;
  /** Whether it is a label whose press ticks a box or picks a circle. */
  readonly ticks: boolean;
  readonly current: boolean;
  /** Whether it, or a child of its own, is chosen or has files dragged over it. */
  readonly lit: boolean;
  /** Its fill, its shadow and its cursor with the page's rules for the pointer on. */
  readonly hoverFill: string;
  readonly hoverShadow: string;
  readonly hoverCursor: string;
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
  /** Whether a person presses it, as a button, a link, a choice of a menu or a box's label, and it is on. */
  readonly pressable: boolean;
  /** Whether it is one a person presses, but switched off. */
  readonly off: boolean;
  /** The cursor it shows under the pointer. */
  readonly cursor: string;
  /** Whether it, or a child of its own, is the one chosen, as the open row of a list. */
  readonly current: boolean;
  /** Whether it, or a child of its own, is chosen or has files over it, so its fill may be a highlight. */
  readonly lit: boolean;
  /** Its fill, and whether it casts a shadow, under the pointer. */
  readonly hoverFill: string;
  readonly hoverShadow: boolean;
  readonly clips: boolean;
  readonly floats: boolean;
  /** Whether it sticks as its column scrolls, so rows pass under it. */
  readonly sticks: boolean;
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

/** What `seen` uses in the page, made there once before it runs, as it can reach nothing else. */
export interface PageTools {
  /**
   * Switches the page's rules for the pointer, the focus and a press: off, as a page at rest
   * shows, on for the pointer alone, or back as the page wrote them.
   */
  readonly set: (state: "rest" | "hover" | "page") => void;
  /** The boxes of the first text `element` holds itself, one for each direction it runs in. */
  readonly pieces: (element: Element) => Seen["pieces"];
  /** Whether `element` is a label whose press ticks a box or picks a circle. */
  readonly ticks: (element: Element) => boolean;
  /** Whether `element` is switched off, or is the label of a box or a circle switched off. */
  readonly off: (element: Element) => boolean;
}

/** What `seen` reads: the styles a designer looks at, with the tools it uses in the page. */
export interface Look {
  readonly properties: readonly string[];
  readonly tools: PageTools;
}

/**
 * In the page: the tools `seen` uses. The switch covers every rule whose selector names the
 * pointer, the focus or a press, wherever it is nested, and turns transitions off while it is
 * switched, so a change shows at once.
 */
export function pageTools(): PageTools {
  let rules: { readonly rule: CSSStyleRule; readonly text: string }[] = [];
  const walk = (list: CSSRuleList): void => {
    for (const rule of list) {
      if (rule instanceof CSSStyleRule && /:(hover|focus|active)/.test(rule.selectorText))
        rules.push({ rule, text: rule.selectorText });
      if (rule instanceof CSSGroupingRule) walk(rule.cssRules);
    }
  };
  const still = new CSSStyleSheet();
  still.replaceSync("*, ::before, ::after { transition: none !important; }");
  const others = () => document.adoptedStyleSheets.filter((sheet) => sheet !== still);
  const set = (state: "rest" | "hover" | "page") => {
    // Read each time the page is switched, as another sheet with the same words has its own rules.
    if (state === "rest") {
      rules = [];
      for (const sheet of [...document.styleSheets, ...others()]) walk(sheet.cssRules);
    }
    if (state !== "page") document.adoptedStyleSheets = [...others(), still];
    // `:is(*, .hover)` and `:not(*, .hover)` match `:hover`'s specificity; an even backslash count
    // before `:` starts a real pseudo-class, while an odd count escapes a literal colon.
    for (const { rule, text } of rules)
      rule.selectorText =
        state === "page"
          ? text
          : text
              .replace(
                /((?:^|[^\\])(?:\\\\)*):hover\b/g,
                state === "hover" ? "$1:is(*, .hover)" : "$1:not(*, .hover)",
              )
              .replace(
                /((?:^|[^\\])(?:\\\\)*):(focus-visible|focus-within|focus|active)\b/g,
                "$1:not(*)",
              );
    if (state !== "page") return;
    // The page is styled as it was before transitions come back, so going back starts none.
    document.body.getBoundingClientRect();
    document.adoptedStyleSheets = others();
  };
  const range = document.createRange();
  const pieces = (element: Element) => {
    const text = [...element.childNodes].find(
      (child) => child.nodeType === Node.TEXT_NODE && (child.textContent ?? "").trim() !== "",
    );
    if (text === undefined) return [];
    range.selectNodeContents(text);
    return [...range.getClientRects()].map(({ x, y, width, height }) => ({ x, y, width, height }));
  };
  const choice = '[type="checkbox"], [type="radio"]';
  const box = (element: Element) =>
    element instanceof HTMLLabelElement && element.control?.matches(choice)
      ? element.control
      : null;
  const ticks = (element: Element) => box(element) !== null;
  const switchedOff = ':disabled, [aria-disabled="true"], [data-disabled]';
  const off = (element: Element) =>
    element.matches(switchedOff) || (box(element)?.matches(switchedOff) ?? false);
  return { set, pieces, ticks, off };
}

/**
 * Every element of the body that shows at rest, parents before their children, with what `look`
 * reads of it at rest and its fill and shadow under the pointer. The page paints none of it.
 */
export function seen({ properties, tools }: Look): Seen[] {
  const all: Omit<Seen, "hoverFill" | "hoverShadow" | "hoverCursor">[] = [];
  const indexOf = new Map<Element, number>();
  const current =
    '[aria-current]:not([aria-current="false"]), [aria-selected="true"], [aria-checked="true"], [data-checked]';
  // A part that files are dragged over, or a choice the keys light, lights up as a chosen one
  // does, and is no chosen row.
  const lit = `${current}, [data-over], [data-highlighted]`;
  tools.set("rest");
  try {
    for (const element of [document.body, ...document.body.querySelectorAll("*")]) {
      // A drawn picture and a site's own page lay out their own parts, by others' rules.
      if (element.parentElement?.closest('svg, [role="img"], [data-site]')) continue;
      const rect = element.getBoundingClientRect();
      const shows = element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
      if (!shows || rect.width < 2 || rect.height < 2) continue;
      const style = getComputedStyle(element);
      const values = Object.fromEntries(
        properties.map((name) => [name, style.getPropertyValue(name)]),
      );
      // A body with no fill of its own shows the page's, which the root element sets.
      if (element === document.body && style.backgroundColor === "rgba(0, 0, 0, 0)")
        values["background-color"] = getComputedStyle(document.documentElement).backgroundColor;
      let up = element.parentElement;
      while (up !== null && !indexOf.has(up)) up = up.parentElement;
      indexOf.set(element, all.length);
      all.push({
        parent: up === null ? -1 : (indexOf.get(up) ?? -1),
        tag: element.tagName.toLowerCase(),
        role: element.getAttribute("role") ?? "",
        part: element.getAttribute("data-part") ?? "",
        label: (element.getAttribute("aria-label") ?? element.textContent ?? "")
          .trim()
          .slice(0, 28),
        // A part a row hides makes it no other kind of row.
        children: [...element.children]
          .filter((child) =>
            child.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
          )
          .map((child) => child.tagName)
          .join(),
        box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        pieces: tools.pieces(element),
        tabbable: element.hasAttribute("tabindex"),
        disabled: tools.off(element),
        ticks: tools.ticks(element),
        current: [element, ...element.children].some((one) => one.matches(current)),
        lit: [element, ...element.children].some((one) => one.matches(lit)),
        style: values,
      });
    }
    tools.set("hover");
    const elements = [...indexOf.keys()];
    return all.map((one, at) => {
      const { backgroundColor, boxShadow, cursor } = getComputedStyle(
        elements[at] ?? document.body,
      );
      return { ...one, hoverFill: backgroundColor, hoverShadow: boxShadow, hoverCursor: cursor };
    });
  } finally {
    tools.set("page");
  }
}

const FIELD = /^(input|textarea|select)$/;
const FIELD_ROLE = /^(textbox|combobox)$/;
const BUTTON = /^(button|a|label|summary)$/;
const BUTTON_ROLE = /^(button|link|menuitem|menuitemradio|tab|radio|checkbox|switch|option)$/;
// What a person presses, by tag or role. A label is pressed only when it ticks a box, as most name
// a field, and a field shows the text cursor.
const PRESSED = /^(a|button|summary)$/;
const PRESSED_ROLE =
  /^(button|link|menuitem|menuitemradio|menuitemcheckbox|tab|radio|checkbox|switch|option)$/;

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
  // A button that opens a list, as a picker's does, takes the role of a field, but its words show it.
  if (FIELD.test(one.tag) || (one.tag !== "button" && FIELD_ROLE.test(one.role))) return "field";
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
  const pressed = one.ticks || PRESSED.test(one.tag) || PRESSED_ROLE.test(one.role);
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
    pressable: pressed && !one.disabled,
    off: pressed && one.disabled,
    cursor: one.hoverCursor,
    current: one.current,
    lit: one.lit,
    hoverFill: one.hoverFill,
    hoverShadow: one.hoverShadow !== "none",
    clips: (one.style["overflow"] ?? "visible") !== "visible",
    // A part that sticks as its column scrolls still sits in that column.
    floats: /^(fixed|absolute)$/.test(one.style["position"] ?? ""),
    sticks: one.style["position"] === "sticky",
  };
}
