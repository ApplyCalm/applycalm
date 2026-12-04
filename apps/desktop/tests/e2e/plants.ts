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
  line.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 180_000 });
}

/** A line whose short fade runs at no speed, so it never ends though it is not paused. */
export function plantStillFade(): void {
  const line = document.body.appendChild(document.createElement("p"));
  line.id = "still";
  line.textContent = "Orchard Lane";
  line.animate([{ opacity: 0.5 }, { opacity: 1 }], { duration: 500 }).playbackRate = 0;
}
