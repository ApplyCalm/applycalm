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

/** A line that fades in over three minutes, longer than any wait of the tests. */
export function plantSlowFade(): void {
  const line = document.body.appendChild(document.createElement("p"));
  line.id = "slow";
  line.textContent = "Kestrel Maps";
  line.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 180_000, id: "slow fade" });
}

/** A line whose short fade runs at no speed, so it never ends though it is not paused. */
export function plantStillFade(): void {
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

/**
 * Six tiles with rounded corners on a light panel. Under the pointer the first fills only on a
 * screen 1 px wide, the second drops a shadow it never had, the third fills as the panel does,
 * and the others fill as a tab does: the fifth by a rule a later one of one class follows, and
 * the sixth by a class whose name holds the word hover, as `wide:hover:` names one.
 */
export function plantHoverTiles(): void {
  const panel = document.createElement("div");
  panel.id = "tiles";
  panel.style.cssText = "background: rgb(250, 250, 250); padding: 8px";
  const words = ["Orchard Lane", "Kestrel Maps", "Saffron Pay", "Tallbird", "Wrenfield", "Marlow"];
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
    ".wide\\:hover\\:fill:hover { background: rgb(230, 226, 216) }",
  ])
    sheet?.insertRule(rule, sheet.cssRules.length);
  (document.querySelector("[data-part=agent]") ?? document.body).prepend(panel);
}

/** A row whose field has a faint edge that turns dark while the pointer is anywhere on the row. */
export function plantRowField(): void {
  const row = document.createElement("div");
  row.id = "row";
  row.className = "planted-row";
  row.style.cssText = "display: flex; gap: 16px; padding: 8px 16px";
  row.appendChild(document.createElement("span")).textContent = "Orchard Lane";
  const field = row.appendChild(document.createElement("input"));
  field.className = "planted-field";
  field.setAttribute("aria-label", "Kestrel");
  const sheet = document.styleSheets[0];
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

/** Two choices of one group, each a round radio with a clear edge inside its label. */
export function plantRadios(): void {
  const group = document.createElement("div");
  group.id = "radios";
  for (const words of ["Orchard Lane", "Kestrel Maps"]) {
    const label = group.appendChild(document.createElement("label"));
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
 * pass does. Two under a menu have good colours that are not all a person sees: one lies over a
 * gradient as dark as its text, and one is seen through.
 */
export function plantFaintFields(): void {
  const pane = document.querySelector("[data-part=agent]") ?? document.body;
  const menu = { background: "#ffffff", role: "menu" };
  const dark = "color: #333333; background: #ffffff";
  const fields: { name: string; background?: string; role?: string; look?: string }[] = [
    { name: "faint" },
    { name: "veiled", background: "none" },
    { name: "covered", ...menu },
    { name: "pictured", ...menu, look: `${dark} linear-gradient(#333333, #333333)` },
    { name: "dimmed", ...menu, look: `${dark}; opacity: 0.3` },
  ];
  for (const { name, background, role, look } of fields) {
    const box = document.createElement("div");
    box.style.position = "relative";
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
