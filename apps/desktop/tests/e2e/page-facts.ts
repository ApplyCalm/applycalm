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
  /** The whole text, of which `text` holds the lines that show. */
  readonly whole: string;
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
  /** Its width and its height, in whole pixels. */
  readonly size: readonly number[];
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
  /** The names of the fields a person sees in each form. */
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
  // A hit test passes through a part that is inert or takes no pointer, which still covers what
  // lies under it, as the sidebar does behind an open dropdown. Both are lifted for the reading.
  const inert = [...document.querySelectorAll<HTMLElement>("[inert]")];
  for (const part of inert) part.inert = false;
  document.adoptedStyleSheets.push(new CSSStyleSheet());
  document.adoptedStyleSheets.at(-1)?.replaceSync("* { pointer-events: auto !important }");
  const runs: TextRun[] = [];
  const painted = { visibilityProperty: true, opacityProperty: true };
  // No fill at all is written as rgba(255, 255, 255, 0) or oklab(1 0 0 / 0).
  const hides = (at: Element) =>
    at.checkVisibility(painted) && !/(^rgba.*,|\/) 0\)$/.test(getComputedStyle(at).backgroundColor);
  const owners = [...document.querySelectorAll("*")];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode())
    if (/\S/.test(node.textContent ?? "") && node.parentElement?.checkVisibility(painted))
      read(node, node.parentElement);
  for (const part of inert) part.inert = true;
  document.adoptedStyleSheets.pop();
  return runs.filter((run) => run.boxes.length > 0);
  function read(node: Node, owner: Element): void {
    let [left, top, right, bottom] = [0, 0, innerWidth, innerHeight];
    for (let box: Element | null = owner; box !== null; box = box.parentElement) {
      const { overflow, clipPath } = getComputedStyle(box);
      const inset = /^inset\(([\d.px ]+)\)$/.exec(clipPath)?.[1];
      if (overflow === "visible" && inset === undefined) continue;
      const [t = 0, r = t, b = t, l = r] = inset?.split(" ").map(Number.parseFloat) ?? [];
      const edge = box.getBoundingClientRect();
      [left, top] = [Math.max(left, edge.left + l), Math.max(top, edge.top + t)];
      [right, bottom] = [Math.min(right, edge.right - r), Math.min(bottom, edge.bottom - b)];
    }
    const boxes: Box[] = [];
    const range = document.createRange();
    range.selectNodeContents(node);
    const lines = [...range.getClientRects()];
    for (const r of lines) {
      const [x, y] = [Math.max(r.left, left), Math.max(r.top, top)];
      const [width, height] = [Math.min(r.right, right) - x, Math.min(r.bottom, bottom) - y];
      // Text under an element with a background of its own, such as a menu, cannot be seen. Each
      // line is asked for, as a menu may cover one line of a paragraph and not the next.
      const parts = document.elementsFromPoint(x + width / 2, y + height / 2);
      const first = parts.find((at) => at.contains(owner) || hides(at));
      if (width > 0 && height > 0 && first?.contains(owner) !== false)
        boxes.push({ x, y, width, height });
    }
    const text = node.textContent ?? "";
    // The words of the lines that show. A line cut at its side keeps them all, as an ellipsis does.
    const middles = boxes.map((box) => box.y + box.height / 2);
    const words = [...text.matchAll(/\S+/g)].filter(({ index, 0: word }) => {
      range.setStart(node, index);
      range.setEnd(node, index + word.length);
      const parts = [...range.getClientRects()];
      return parts.some((r) => middles.some((y) => y > r.top && y < r.bottom));
    });
    const { fontSize, fontWeight } = getComputedStyle(owner);
    runs.push({
      text: boxes.length === lines.length ? text.trim() : words.join(" "),
      whole: text.trim(),
      size: Number.parseFloat(fontSize),
      owner: owners.indexOf(owner),
      boxes,
      weight: Number.parseFloat(fontWeight),
      heavyAllowed: owner.closest('[data-part="page"], [data-part="agent"] h1') !== null,
    });
  }
}

/** Headings, current entries, the navigation and the places of the marked parts, of what shows. */
export function structure(): Omit<Structure, "forms"> {
  const painted = { visibilityProperty: true, opacityProperty: true };
  const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")]
    .filter((heading) => heading.checkVisibility(painted))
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
    .filter((group) => group.checkVisibility(painted) && group.querySelectorAll(current).length > 1)
    .map((group) => group.getAttribute("aria-label") ?? group.tagName.toLowerCase());
  const navigation = [...document.querySelectorAll("nav a, nav button")].filter((link) =>
    link.checkVisibility(painted),
  ).length;
  const parts = [...document.querySelectorAll<HTMLElement>("[data-part]")]
    .filter((element) => element.checkVisibility(painted))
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
    document.querySelector("[data-part=sidebar-button]")?.checkVisibility(painted) ?? false;
  const dialog = [...document.querySelectorAll("[role=dialog], [role=alertdialog]")].some((shown) =>
    shown.checkVisibility(painted),
  );
  return { headings, crowded, navigation, sidebarButton, dialog, parts, width: innerWidth };
}

// An explicit accessible name takes precedence over the field’s label.
export function fieldNames(): string[][] {
  const there = { visibilityProperty: true };
  return [...document.querySelectorAll("form")]
    .filter((form) => form.checkVisibility(there))
    .map((form) =>
      [...form.querySelectorAll<HTMLInputElement>("input, select, textarea")]
        .filter((field) => field.type !== "hidden" && field.checkVisibility(there))
        .map((field) => {
          const pointed = (field.getAttribute("aria-labelledby") ?? "")
            .split(/\s+/)
            .map((id) => document.getElementById(id)?.textContent ?? "")
            .join(" ");
          const names = [pointed, field.ariaLabel, field.labels?.[0]?.textContent];
          return names.map((name) => name?.trim() ?? "").find((name) => name !== "") ?? "";
        }),
    );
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

// A clamp, mask or scroll area can hide lines on purpose. Check the lines it leaves visible
// against every outer box that might clip them.
export function hiddenLines(): string[] {
  const found = new Set<string>();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const words = (node.textContent ?? "").trim();
    const owner = node.parentElement;
    const painted = { visibilityProperty: true, opacityProperty: true };
    if (words === "" || !owner?.checkVisibility(painted)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    let middles = [...range.getClientRects()].map((line) => line.top + line.height / 2);
    let box: Element | null = owner;
    while (box !== null && middles.length > 0) {
      const { overflowY, webkitLineClamp, maskImage, flexWrap, position, display } =
        getComputedStyle(box);
      const meant = `${webkitLineClamp} ${maskImage} ${flexWrap}` !== "none none nowrap";
      const { top, bottom } = box.getBoundingClientRect();
      // Nothing inline clips what it holds.
      const clips = overflowY !== "visible" && display !== "inline";
      const hides = clips && middles.some((middle) => middle < top || middle > bottom);
      if (hides && !meant && !/auto|scroll/.test(overflowY) && box.clientHeight > 1)
        found.add(`${box.tagName.toLowerCase()} "${words.slice(0, 40)}"`);
      // The lines it shows may still be hidden by a box around it.
      if (hides) middles = middles.filter((middle) => middle >= top && middle <= bottom);
      // A box placed over the page is cut only by what it is placed in.
      const placed = /^(absolute|fixed)$/.test(position);
      const holder: Element | null =
        placed && box instanceof HTMLElement ? box.offsetParent : box.parentElement;
      box = holder;
    }
  }
  return [...found];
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
        // The laid-out size: a spinning icon's box grows while it turns.
        size: [style.width, style.height].map((side) => Math.round(Number.parseFloat(side))),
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

// A list of choices can cover the browser only when it floats above the page.
export function popupsAndPage(): { readonly popups: Box[]; readonly page: Box | undefined } {
  const painted = { visibilityProperty: true, opacityProperty: true };
  const lists = [...document.querySelectorAll("[role=listbox]")]
    .filter((list) => list.checkVisibility(painted) && list.closest("[data-part=page]") === null)
    .flatMap((list) => {
      let at: Element | null = list;
      while (at !== null && !/^(absolute|fixed)$/.test(getComputedStyle(at).position))
        at = at.parentElement;
      return at === null ? [] : [at];
    });
  const named = document.querySelectorAll("[role=menu], [role=dialog], [data-overlay]");
  const popups = [...new Set([...named, ...lists])]
    .filter((element) => element.checkVisibility(painted))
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
