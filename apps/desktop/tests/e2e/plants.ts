// Flaws the self-tests of the design review plant in a page. Each runs inside the page through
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
