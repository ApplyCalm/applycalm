// Flaws the self-tests of the design review and of the measured pass plant in a page. Each runs inside the page through
// page.evaluate, so it uses nothing from this module's scope.

/** Three lines of one column, the last 2 px in from the others: off the line they share. */
export function plantOffLine(): void {
  const column = document.createElement("div");
  column.id = "planted";
  for (const [at, words] of ["Orchard Lane", "Kestrel Maps", "Saffron Pay"].entries()) {
    const line = column.appendChild(document.createElement("p"));
    line.textContent = words;
    if (at === 2) line.style.marginInlineStart = "2px";
  }
  (document.querySelector("[data-part=agent]") ?? document.body).prepend(column);
}

/**
 * A heading over a list whose first row is filled 8 px before its words, which start on the
 * heading's line, as a row of the sidebar is while files are dragged over it, and a choice of a
 * picker is while the keys light it, when `mark` names that.
 */
export function plantLitRow(mark: "" | "over" | "highlighted"): void {
  const column = document.createElement("div");
  column.id = mark === "" ? "unlit" : `lit-${mark}`;
  column.style.paddingInline = "16px";
  column.appendChild(document.createElement("p")).textContent = "Working on";
  const list = column.appendChild(document.createElement("ul"));
  list.style.marginInline = "-8px";
  for (const words of ["Orchard Lane", "Kestrel Maps"]) {
    const row = list
      .appendChild(document.createElement("li"))
      .appendChild(document.createElement("a"));
    row.href = "#planted-row";
    row.textContent = words;
    row.style.display = "block";
    row.style.paddingInline = "8px";
  }
  const first = list.querySelector("a");
  if (first === null) throw new Error("The planted list has no row");
  first.style.backgroundColor = "rgb(229, 229, 229)";
  if (mark !== "") first.dataset[mark] = "";
  (document.querySelector("[data-part=agent]") ?? document.body).prepend(column);
}

/** A line that fades in over three minutes, longer than any wait of the tests. */
export function plantSlowFade(): void {
  const line = document.body.appendChild(document.createElement("p"));
  line.id = "slow";
  line.textContent = "Kestrel Maps";
  line.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 180_000, id: "slow fade" });
}

/** Two lines that fade in: one within a moment, and one at no speed, which never ends though it is not paused. */
export function plantStillFade(): void {
  const short = document.body.appendChild(document.createElement("p"));
  short.textContent = "Kestrel Maps";
  short.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 500, id: "short fade" });
  const line = document.body.appendChild(document.createElement("p"));
  line.id = "still";
  line.textContent = "Orchard Lane";
  line.animate([{ opacity: 0.5 }, { opacity: 1 }], {
    duration: 500,
    id: "still fade",
  }).playbackRate = 0;
}

/** A line that shows after 2 s and fades in over 2 s more, so it ends after 4 s. */
export function plantLateFade(): void {
  window.setTimeout(() => {
    const line = document.body.appendChild(document.createElement("p"));
    line.id = "late";
    line.textContent = "Saffron Pay";
    line.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 2000, id: "late fade" });
  }, 2000);
}

/** Fonts that never finish loading, as when a font's request gets no answer. */
export function plantEndlessFonts(): void {
  Object.defineProperty(document.fonts, "ready", { value: new Promise(() => undefined) });
}

/**
 * Buttons and boxes' labels, each with the cursor it shows under the pointer: the arrow, the arrow
 * switched off, the hand switched off, the hand only at rest, the hand only under the pointer, the
 * arrow on the words that tick a box, and the arrow and the hand on the words of a box switched off,
 * natively or by its attributes.
 */
export function plantArrowButtons(): void {
  const row = document.createElement("div");
  row.id = "arrows";
  // The page's own first sheet takes rules its policy would refuse in a new style element.
  const sheet = document.styleSheets[0];
  for (const rule of [
    "#arrows .rest:hover { cursor: default }",
    "#arrows .over { cursor: default }",
    "#arrows .over:hover { cursor: pointer }",
  ])
    sheet?.insertRule(rule, sheet.cssRules.length);
  const kinds = [
    ["Orchard Lane", "default", false, ""],
    ["Kestrel Maps", "default", true, ""],
    ["Linden Yard", "pointer", true, ""],
    ["Willow Court", "", false, "rest"],
    ["Birch Row", "", false, "over"],
  ] as const;
  for (const [words, cursor, off, name] of kinds) {
    const button = row.appendChild(document.createElement("button"));
    button.textContent = words;
    button.style.cursor = cursor;
    button.disabled = off;
    button.className = name;
  }
  const boxes = [
    ["Fern Hollow", "default", ""],
    ["Aspen Way", "default", "disabled"],
    ["Cedar Close", "pointer", "disabled"],
    ["Hazel Bank", "default", "aria-disabled"],
    ["Rowan Rise", "pointer", "data-disabled"],
  ] as const;
  for (const [at, [words, cursor, off]] of boxes.entries()) {
    const box = row.appendChild(document.createElement("input"));
    box.type = "checkbox";
    box.id = `planted-box-${at}`;
    box.hidden = true;
    if (off !== "") box.setAttribute(off, off === "aria-disabled" ? "true" : "");
    const label = row.appendChild(document.createElement("label"));
    label.htmlFor = box.id;
    label.textContent = words;
    label.style.cursor = cursor;
  }
  (document.querySelector("[data-part=agent]") ?? document.body).prepend(row);
}

/** Two lines, and under them a filled button whose fill starts 8 px before them and its label with them. */
export function plantFilledButton(): void {
  const column = document.createElement("div");
  column.id = "filled";
  column.style.paddingInlineStart = "16px";
  for (const words of ["Orchard Lane", "Kestrel Maps"])
    column.appendChild(document.createElement("p")).textContent = words;
  const button = column.appendChild(document.createElement("button"));
  button.textContent = "Saffron Pay";
  button.style.cssText =
    "display: block; margin-inline-start: -8px; padding: 4px 8px; border: 0; text-align: start; background: rgb(43, 74, 120); color: white";
  (document.querySelector("[data-part=agent]") ?? document.body).prepend(column);
}

/**
 * Two parts on a light panel that open a list: a button with no edge, which its words show, and a
 * field whose edge is too faint to find it by.
 */
export function plantLists(): void {
  const panel = document.body.appendChild(document.createElement("div"));
  panel.id = "lists";
  panel.style.cssText = "background: rgb(255, 255, 255); padding: 8px; display: flex; gap: 8px";
  const button = panel.appendChild(document.createElement("button"));
  button.setAttribute("role", "combobox");
  button.setAttribute("aria-expanded", "false");
  button.textContent = "Wrenfield";
  button.style.cssText = "border: none; background: transparent; cursor: pointer";
  const field = panel.appendChild(document.createElement("input"));
  field.setAttribute("role", "combobox");
  field.setAttribute("aria-label", "Marlow");
  field.style.cssText = "border: 1px solid rgb(240, 240, 240); background: transparent";
}

/** A preview screen kept in the page but not shown. */
export function plantHiddenScreen(): void {
  const screen = document.body.appendChild(document.createElement("div"));
  screen.dataset["screen"] = "kestrel-hidden";
  screen.textContent = "Kestrel Maps";
  screen.hidden = true;
}

/** A field straight on the page, its light edge drawn for the page's dark ground. */
export function plantFieldOnPage(): void {
  const field = document.body.appendChild(document.createElement("input"));
  field.id = "on-page";
  field.setAttribute("aria-label", "Orchard Lane");
  field.style.cssText =
    "position: absolute; inset-block-start: 8px; inset-inline-start: 8px; border: 1px solid rgb(200, 200, 200); background: transparent";
}

// The first three hover styles and the translucent seventh tile leave no visible fill.
// The rest check the cascade and a class name that contains the word hover.
export function plantHoverTiles(): void {
  const panel = document.createElement("div");
  panel.id = "tiles";
  panel.style.cssText = "background: rgb(250, 250, 250); padding: 8px";
  const words = "Orchard,Kestrel,Saffron,Tallbird,Wrenfield,Marlow,Harrow".split(",");
  for (const [at, word] of words.entries()) {
    const tile = panel.appendChild(document.createElement("div"));
    tile.className = at === 5 ? "wide:hover:fill" : `planted-tile-${at}`;
    tile.textContent = word;
    tile.style.cssText = "border-radius: 10px; padding: 8px";
  }
  // The page's own first sheet takes rules its policy would refuse in a new style element.
  const sheet = document.styleSheets[0];
  for (const rule of [
    "@media (max-width: 1px) { .planted-tile-0:hover { background: rgb(43, 74, 120) } }",
    ".planted-tile-1:hover { box-shadow: none }",
    ".planted-tile-2:hover { background: rgb(250, 250, 250) }",
    ".planted-tile-3:hover { background: rgb(230, 226, 216) }",
    ".planted-tile-4:hover { background: rgb(230, 226, 216) }",
    ".planted-tile-4 { background: transparent }",
    ".planted-tile-6:hover { background: color-mix(in oklab, rgb(250, 250, 250) 60%, transparent) }",
    ".wide\\:hover\\:fill:hover { background: rgb(230, 226, 216) }",
  ])
    sheet?.insertRule(rule, sheet.cssRules.length);
  (document.querySelector("[data-part=agent]") ?? document.body).prepend(panel);
}

// Replacing the adopted sheet should still reveal the faint edge when the row appears.
export function plantRowField(sheets: "own" | "adopted"): void {
  const row = document.createElement("div");
  row.id = "row";
  row.className = "planted-row";
  row.style.cssText = "display: flex; gap: 16px; padding: 8px 16px";
  row.appendChild(document.createElement("span")).textContent = "Orchard Lane";
  const field = row.appendChild(document.createElement("input"));
  field.className = "planted-field";
  field.setAttribute("aria-label", "Kestrel");
  row.hidden = sheets === "adopted";
  const adopted = new CSSStyleSheet();
  if (sheets === "adopted") document.adoptedStyleSheets.push(adopted);
  const sheet = sheets === "own" ? document.styleSheets[0] : adopted;
  for (const rule of [
    ".planted-field { border: 1px solid rgb(240, 240, 240); background: transparent }",
    ".planted-row:hover .planted-field { border-color: rgb(0, 0, 0) }",
  ])
    sheet?.insertRule(rule, sheet.cssRules.length);
  (document.querySelector("[data-part=agent]") ?? document.body).prepend(row);
}

/** Three rows of text, each with a line under it but the middle one, which holds a hidden part. */
export function plantHiddenPart(): void {
  const list = document.createElement("div");
  list.id = "rows";
  for (const [at, words] of ["Orchard Lane", "Kestrel Maps", "Saffron Pay"].entries()) {
    const row = list.appendChild(document.createElement("div"));
    row.textContent = words;
    row.style.cssText = `padding: 8px; border-bottom: ${at === 1 ? 0 : 1}px solid rgb(140, 135, 124)`;
    if (at === 1) row.appendChild(document.createElement("span")).hidden = true;
  }
  (document.querySelector("[data-part=agent]") ?? document.body).prepend(list);
}

/** Two choices of one group, each a round radio with a clear edge inside its label, which shows the hand. */
export function plantRadios(): void {
  const group = document.createElement("div");
  group.id = "radios";
  for (const words of ["Orchard Lane", "Kestrel Maps"]) {
    const label = group.appendChild(document.createElement("label"));
    label.style.cursor = "pointer";
    const radio = label.appendChild(document.createElement("input"));
    radio.type = "radio";
    radio.name = "planted";
    radio.style.cssText =
      "appearance: none; margin: 0; width: 16px; height: 16px; border: 1px solid rgb(60, 60, 60); border-radius: 50%";
    label.append(words);
  }
  (document.querySelector("[data-part=agent]") ?? document.body).prepend(group);
}

/** Preview screens kept in the page, one hidden by visibility and one wholly see-through. */
export function plantUnseenScreens(): void {
  for (const [screen, style] of [
    ["kestrel-unseen", "visibility: hidden"],
    ["kestrel-faded", "opacity: 0"],
  ]) {
    const one = document.body.appendChild(document.createElement("div"));
    one.dataset["screen"] = screen;
    one.textContent = "Kestrel Maps";
    one.style.cssText = style ?? "";
  }
}

/** Three lines of one column, the second hidden 2 px in and the third see-through 4 px in. */
export function plantUnseenOffLine(): void {
  const column = document.createElement("div");
  column.id = "unseen";
  const hidden = [
    "",
    "margin-inline-start: 2px; visibility: hidden",
    "margin-inline-start: 4px; opacity: 0",
  ];
  for (const [at, words] of ["Orchard Lane", "Kestrel Maps", "Saffron Pay"].entries()) {
    const line = column.appendChild(document.createElement("p"));
    line.textContent = words;
    line.style.cssText = hidden[at] ?? "";
  }
  (document.querySelector("[data-part=agent]") ?? document.body).prepend(column);
}

/**
 * Empty fields whose text would be hard to read. Three are faint: in the open, under a see-through
 * layer that hides nothing, and under a menu, where axe cannot weigh the field and the measured
 * pass does. The rest lie under a menu with good colours that are not all a person sees, one for
 * each thing the pass's own reading refuses, on the field or on the box around it.
 */
export function plantFaintFields(): void {
  const pane = document.querySelector("[data-part=agent]") ?? document.body;
  const menu = { background: "#ffffff", role: "menu" };
  const dark = "color: #333333; background: #ffffff";
  const gradient = "linear-gradient(#333333, #333333)";
  type Field = { name: string; background?: string; role?: string; look?: string; around?: string };
  const fields: Field[] = [
    { name: "faint" },
    { name: "veiled", background: "none" },
    { name: "covered", ...menu },
    { name: "pictured", ...menu, look: `${dark} ${gradient}` },
    { name: "dimmed", ...menu, look: `${dark}; opacity: 0.3` },
    { name: "filtered", ...menu, look: `${dark}; filter: opacity(0.3)` },
    { name: "blended", ...menu, look: `${dark}; mix-blend-mode: difference` },
    { name: "filled", ...menu, look: `${dark}; -webkit-text-fill-color: #e6e6e6` },
    { name: "faded", ...menu, look: dark, around: "opacity: 0.3" },
    {
      name: "backed",
      ...menu,
      look: "color: #333333; background: none",
      around: `background: ${gradient}`,
    },
  ];
  for (const { name, background, role, look, around = "" } of fields) {
    const box = document.createElement("div");
    box.style.cssText = `position: relative; ${around}`;
    const area = box.appendChild(document.createElement("textarea"));
    Object.assign(area, { id: `planted-${name}`, ariaLabel: name });
    area.style.cssText = look ?? "color: #e6e6e6";
    pane.prepend(box);
    if (background === undefined) continue;
    const over = box.appendChild(document.createElement("div"));
    Object.assign(over, { id: `over-${name}`, role: role ?? null });
    Object.assign(over.style, { position: "absolute", inset: "0", background });
  }
}

/** The fields of plantFaintFields that lie under a part planted over them. */
export const layeredFields = [
  "veiled",
  "covered",
  "pictured",
  "dimmed",
  "filtered",
  "blended",
  "filled",
  "faded",
  "backed",
] as const;

/** What the measured pass says of each field of plantFaintFields: axe's finding, or the pass's own reading. */
export const faintFieldFaults = [
  /^axe color-contrast \(could not decide: emptyValue\).*#planted-faint/,
  /^axe color-contrast \(could not decide: emptyValue\).*#planted-veiled/,
  /^Text under 4\.5 to 1: #planted-covered is rgb\(230, 230, 230\) on rgb\(/,
  /^Text under 4\.5 to 1: #planted-pictured is rgb\(51, 51, 51\) on linear-gradient/,
  /^Text under 4\.5 to 1: #planted-dimmed is rgb\(51, 51, 51\) on textarea with opacity 0\.3/,
  /^Text under 4\.5 to 1: #planted-filtered is rgb\(51, 51, 51\) on textarea with opacity 1, filter opacity\(0\.3\)/,
  /^Text under 4\.5 to 1: #planted-blended is rgb\(51, 51, 51\) on textarea with opacity 1, filter none, blend difference/,
  /^Text under 4\.5 to 1: #planted-filled is rgb\(51, 51, 51\) on a text fill of rgb\(230, 230, 230\)/,
  /^Text under 4\.5 to 1: #planted-faded is rgb\(51, 51, 51\) on div with opacity 0\.3/,
  /^Text under 4\.5 to 1: #planted-backed is rgb\(51, 51, 51\) on linear-gradient/,
] as const;
