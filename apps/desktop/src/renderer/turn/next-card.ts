// Where a card of Your turn comes up after an answer: with its top just under the line that says what
// came of the answer, as T3 Code's next question starts at its top.

/** The room between the line and the card. */
const GAP = 8;

/** How far a list has to scroll for a card at `top`, which shows from `from` down to `to`. */
export function scrollFor(
  top: number,
  { from, to }: { readonly from: number; readonly to: number },
) {
  const inSight = top >= from && top <= from + (to - from) / 2;
  return inSight ? 0 : top - from - GAP;
}

/** Brings the card in `part` into sight, with the focus where nothing else has it, or `always`. */
export function bringUp(part: HTMLElement, always: boolean): void {
  const card = part.querySelector<HTMLElement>("article");
  const list = part.closest<HTMLElement>("[data-part=your-turn]");
  if (card === null || list === null) return;
  const { top, bottom } = list.getBoundingClientRect();
  const said = list.querySelector("[data-part=answer-said]")?.getBoundingClientRect();
  // The line sticks to the top of the list, so it covers what scrolls under it.
  const from = top + (said?.height ?? 0);
  list.scrollBy(0, scrollFor(card.getBoundingClientRect().top, { from, to: bottom }));
  if (always || document.activeElement === document.body) card.focus({ preventScroll: true });
}
