// What the measured pass reads from a page. Each function runs inside the page through
// page.evaluate, so it uses nothing from this module's scope. measure.ts judges what they return.

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** One visible text node: its text, its size in px, the element that holds it, and its boxes. */
export interface TextRun {
  readonly text: string;
  readonly size: number;
  readonly owner: number;
  readonly boxes: readonly Box[];
  readonly weight: number;
  /** The brief gives weight 600 to the open application's role, and a site's page sets its own. */
  readonly heavyAllowed: boolean;
}

export interface IconFacts {
  readonly name: string;
  readonly color: string;
  readonly background: string;
  readonly transform: string;
  readonly scale: string;
  readonly size: number;
}

export interface Part {
  readonly part: string;
  readonly start: number;
  readonly end: number;
  /** The part sits at its row's end, and says so with `data-part-edge="end"`. */
  readonly atEnd: boolean;
  readonly slot?: { readonly start: number; readonly end: number };
}

export interface Structure {
  readonly headings: readonly number[];
  readonly crowded: readonly string[];
  readonly forms: readonly (readonly string[])[];
  readonly navigation: number;
  /** The frame's button that shows the sidebar when the window is too narrow for it. */
  readonly sidebarButton: boolean;
  /** A modal dialog shows, and its backdrop covers the frame. */
  readonly dialog: boolean;
  readonly parts: readonly Part[];
  readonly width: number;
}

/**
 * Every visible text node, with its boxes cut to what the boxes that clip it let show. Text for
 * screen readers alone sits in a 1 px box that clips it, so none of it is left. The feed clips
 * itself by an inset, to leave nothing behind Scroll to end.
 */
export function textRuns(): TextRun[] {
  // A hit test passes through an inert part, which still covers what lies under it, as the
  // sidebar does behind an open dropdown. Each is lifted while the words are read.
  const inert = [...document.querySelectorAll<HTMLElement>("[inert]")];
  for (const part of inert) part.inert = false;
  try {
    return readRuns();
  } finally {
    for (const part of inert) part.inert = true;
  }
  function readRuns(): TextRun[] {
    const runs: TextRun[] = [];
    const owners = new Map<Element, number>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const text = node.textContent?.trim() ?? "";
      const owner = node.parentElement;
      if (text === "" || owner === null || !owner.checkVisibility()) continue;
      let view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      for (let box: Element | null = owner; box !== null; box = box.parentElement) {
        const { overflow, clipPath } = getComputedStyle(box);
        const inset = /^inset\(([\d.px ]+)\)$/.exec(clipPath)?.[1];
        if (overflow === "visible" && inset === undefined) continue;
        const [t = 0, r = t, b = t, l = r] = inset?.split(" ").map(Number.parseFloat) ?? [];
        const edge = box.getBoundingClientRect();
        view = {
          left: Math.max(view.left, edge.left + l),
          top: Math.max(view.top, edge.top + t),
          right: Math.min(view.right, edge.right - r),
          bottom: Math.min(view.bottom, edge.bottom - b),
        };
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      const boxes = [...range.getClientRects()]
        .map((r) => ({
          x: Math.max(r.left, view.left),
          y: Math.max(r.top, view.top),
          width: Math.min(r.right, view.right) - Math.max(r.left, view.left),
          height: Math.min(r.bottom, view.bottom) - Math.max(r.top, view.top),
        }))
        .filter((box) => box.width > 0 && box.height > 0);
      const first = boxes[0];
      if (first === undefined) continue;
      // Text under an element with a background of its own, such as a menu, cannot be seen.
      let at = document.elementFromPoint(first.x + first.width / 2, first.y + first.height / 2);
      const clear = /^(rgba\(0, 0, 0, 0\)|transparent)$/;
      while (at !== null && !at.contains(owner) && clear.test(getComputedStyle(at).backgroundColor))
        at = at.parentElement;
      if (at !== null && !at.contains(owner)) continue;
      if (!owners.has(owner)) owners.set(owner, owners.size);
      runs.push({
        text,
        size: Number.parseFloat(getComputedStyle(owner).fontSize),
        owner: owners.get(owner) ?? -1,
        boxes,
        weight: Number.parseFloat(getComputedStyle(owner).fontWeight),
        heavyAllowed: owner.closest('[data-part="page"], [data-part="agent"] h1') !== null,
      });
    }
    return runs;
  }
}

/** Headings, current entries, form labels, the navigation and the places of the marked parts. */
export function structure(): Structure {
  const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")]
    .filter((heading) => heading.checkVisibility())
    .map((heading) => Number(heading.tagName.slice(1)));
  // A list that lets several be chosen, as the person's menu, holds several current entries by
  // design, whatever element draws it, and one in each of its groups. A navigation or a menu that
  // claims several is still weighed, since ARIA gives neither that state.
  const several = "[role=listbox][aria-multiselectable=true]";
  const groups = [
    ...document.querySelectorAll(
      `nav, ul, [role=tablist], [role=menu], [role=listbox], ${several} [role=group]`,
    ),
  ].filter((group) => !group.matches(several));
  const current = "[aria-current]:not([aria-current=false]), [aria-selected=true]";
  const crowded = groups
    .filter((group) => group.checkVisibility() && group.querySelectorAll(current).length > 1)
    .map((group) => group.getAttribute("aria-label") ?? group.tagName.toLowerCase());
  const forms = [...document.querySelectorAll("form")]
    .filter((form) => form.checkVisibility())
    .map((form) =>
      [...form.querySelectorAll<HTMLInputElement>("input, select, textarea")].map((field) =>
        (field.labels?.[0]?.textContent ?? field.getAttribute("aria-label") ?? "").trim(),
      ),
    );
  const navigation = [...document.querySelectorAll("nav a, nav button")].filter((link) =>
    link.checkVisibility(),
  ).length;
  const parts = [...document.querySelectorAll<HTMLElement>("[data-part]")]
    .filter((element) => element.checkVisibility())
    .map((element) => {
      const box = element.getBoundingClientRect();
      const rtl = getComputedStyle(element).direction === "rtl";
      const part = element.dataset["part"] ?? "";
      const slot =
        part === "agent-picker" ? element.parentElement?.getBoundingClientRect() : undefined;
      const edges = (rect: DOMRect) => ({
        start: rtl ? innerWidth - rect.right : rect.left,
        end: rtl ? innerWidth - rect.left : rect.right,
      });
      return {
        part,
        ...edges(box),
        ...(slot ? { slot: edges(slot) } : {}),
        atEnd: element.dataset["partEdge"] === "end",
      };
    });
  const sidebarButton =
    document.querySelector("[data-part=sidebar-button]")?.checkVisibility() ?? false;
  const dialog = [...document.querySelectorAll("[role=dialog], [role=alertdialog]")].some((shown) =>
    shown.checkVisibility(),
  );
  return { headings, crowded, forms, navigation, sidebarButton, dialog, parts, width: innerWidth };
}

/** Chromium can paint a placeholder on the right while the empty caret stays on the left. */
export function fieldFaults(): string[] {
  const faults: string[] = [];
  const dir = document.documentElement.dir;
  const side = dir === "rtl" ? "right" : "left";
  const starts = (style: CSSStyleDeclaration) =>
    style.direction === dir && ["start", side, "-webkit-auto"].includes(style.textAlign);
  for (const element of document.querySelectorAll("input, textarea, label")) {
    if (!element.checkVisibility({ visibilityProperty: true })) continue;
    const name = element.localName;
    if (element instanceof HTMLLabelElement) {
      if (!starts(getComputedStyle(element))) faults.push(`label should start in ${dir}`);
      continue;
    }
    if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)) continue;
    if (
      element.value !== "" ||
      !/^(text|search|password|url|tel|email|textarea)$/.test(element.type)
    )
      continue;
    if (!element.matches(`:dir(${dir})`) || !starts(getComputedStyle(element)))
      faults.push(`empty ${name} caret should start in ${dir}`);
    if (element.placeholder && !starts(getComputedStyle(element, "::placeholder")))
      faults.push(`${name} placeholder should start in ${dir}`);
  }
  return faults;
}

/** Every element whose content is cut off or scrolls sideways, apart from an ellipsis. */
export function clipped(): string[] {
  const found: string[] = [];
  const page = document.scrollingElement;
  if (page !== null && page.scrollWidth > page.clientWidth) found.push("the page");
  for (const element of document.body.querySelectorAll<HTMLElement>("*")) {
    if (!element.checkVisibility() || element.scrollWidth <= element.clientWidth + 1) continue;
    // A 1 px box clips text meant for screen readers alone.
    if (element.clientWidth <= 1) continue;
    const style = getComputedStyle(element);
    if (style.overflowX === "visible" || style.textOverflow === "ellipsis") continue;
    const name = element.dataset["part"] ?? element.textContent?.trim().slice(0, 40) ?? "";
    found.push(`${element.tagName.toLowerCase()} "${name}"`);
  }
  return found;
}

/**
 * Each text cut off with an ellipsis whose first letter lies outside its box. A title in the
 * other language's direction loses its beginning this way, not its end.
 */
export function cutAtStart(): string[] {
  const found: string[] = [];
  for (const element of document.body.querySelectorAll<HTMLElement>("*")) {
    if (!element.checkVisibility() || element.scrollWidth <= element.clientWidth + 1) continue;
    if (getComputedStyle(element).textOverflow !== "ellipsis") continue;
    const text = element.textContent ?? "";
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let first = walker.nextNode();
    while (first !== null && (first.textContent ?? "").trim() === "") first = walker.nextNode();
    if (first === null) continue;
    const range = document.createRange();
    const at = (first.textContent ?? "").search(/\S/);
    range.setStart(first, at);
    range.setEnd(first, at + 1);
    const letter = range.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    if (letter.left >= box.left - 0.5 && letter.right <= box.right + 0.5) continue;
    found.push(`${element.tagName.toLowerCase()} "${text.trim().slice(0, 40)}"`);
  }
  return found;
}

/**
 * Each text that takes its direction from its own words, runs the other way from the page, and
 * stops short of the page's start edge. A field is left out: its text starts where typing does.
 */
export function farFromStart(): string[] {
  const found: string[] = [];
  const rtl = document.documentElement.dir === "rtl";
  // A bdi takes its direction from its text, as dir="auto" does, without the attribute.
  for (const element of document.body.querySelectorAll<HTMLElement>('[dir="auto"], bdi')) {
    if (!element.checkVisibility() || element.matches("input, textarea")) continue;
    // An empty field has no text to sit at either edge.
    if ((element.textContent ?? "").trim() === "") continue;
    const style = getComputedStyle(element);
    if (style.direction === document.documentElement.dir) continue;
    const range = document.createRange();
    range.selectNodeContents(element);
    const text = range.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    const gap = rtl
      ? box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight) - text.right
      : text.left - box.left - parseFloat(style.borderLeftWidth) - parseFloat(style.paddingLeft);
    if (gap <= 1) continue;
    found.push(
      `${element.tagName.toLowerCase()} "${(element.textContent ?? "").trim().slice(0, 40)}"`,
    );
  }
  return found;
}

/** Each visible icon's colour, the colour behind it, and whether it is drawn mirrored. */
export function icons(): IconFacts[] {
  return [...document.querySelectorAll("svg")]
    .filter((svg) => svg.checkVisibility())
    .map((svg) => {
      let background = "rgba(0, 0, 0, 0)";
      for (let at: Element | null = svg; at !== null; at = at.parentElement) {
        background = getComputedStyle(at).backgroundColor;
        if (background !== "rgba(0, 0, 0, 0)" && background !== "transparent") break;
      }
      const style = getComputedStyle(svg);
      return {
        name: svg.getAttribute("class") ?? "",
        color: style.color,
        background,
        transform: style.transform,
        scale: style.scale,
        // The laid-out width: a spinning icon's box grows while it turns.
        size: Number.parseFloat(style.width),
      };
    });
}

export interface TextColours {
  readonly target: string;
  readonly color: string;
  readonly background: string;
}

/**
 * The text colour of each element, and the background colour of the element or of its nearest
 * ancestor that has one. What is not two plain colours is named in place of the background, so
 * it reads as no colour: a picture or a gradient up to there, a text fill of another colour, and
 * on the element or any ancestor an opacity under 1, a filter or a blend mode.
 */
export function textColours(selectors: readonly string[]): TextColours[] {
  return selectors.map((target) => {
    const element = document.querySelector(target);
    if (element === null) return { target, color: "", background: "" };
    const { color, webkitTextFillColor: fill } = getComputedStyle(element);
    if (fill !== color) return { target, color, background: `a text fill of ${fill}` };
    let background = "";
    for (let at: Element | null = element; at !== null; at = at.parentElement) {
      const style = getComputedStyle(at);
      const drawn = `opacity ${style.opacity}, filter ${style.filter}, blend ${style.mixBlendMode}`;
      if (drawn !== "opacity 1, filter none, blend normal")
        return { target, color, background: `${at.localName} with ${drawn}` };
      const here = background === "" ? style.backgroundImage : "none";
      if (here !== "none") return { target, color, background: here };
      const plain = style.backgroundColor;
      if (background === "" && plain !== "rgba(0, 0, 0, 0)" && plain !== "transparent")
        background = plain;
    }
    return { target, color, background };
  });
}

/** The boxes of every open menu and popup, and of the browser's page. */
export function popupsAndPage(): { readonly popups: Box[]; readonly page: Box | undefined } {
  const popups = [...document.querySelectorAll("[role=menu], [role=dialog], [data-overlay]")]
    .filter((element) => element.checkVisibility())
    .map((element) => {
      const r = element.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
  const r = document.querySelector("[data-part=page]")?.getBoundingClientRect();
  const page = r === undefined ? undefined : { x: r.x, y: r.y, width: r.width, height: r.height };
  return { popups, page };
}

/** Whether the part on top at the middle of the field `under` is in the part `cover`. */
export function liesOver([cover, under]: readonly [string, string]): boolean {
  const box = document.querySelector(under)?.getBoundingClientRect();
  if (box === undefined) return false;
  const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
  return top?.closest(cover) instanceof Element;
}
