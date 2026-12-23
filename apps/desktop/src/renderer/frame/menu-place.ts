/** The row menu's size: tall enough for all its choices, and a longer list scrolls. */
export const MENU_SIZE = "w-64 max-h-110";
// The furthest from an edge it may start and still show whole: its height and a gap.
const FURTHEST = "100% - 112 * var(--spacing)";

/** Where the menu of the row around `anchor` opens: under the row or over it, whole in the window. */
export function menuPlace(anchor: HTMLElement) {
  const box = (anchor.closest("li") ?? anchor).getBoundingClientRect();
  const start = document.dir === "rtl" ? innerWidth - box.right : box.x;
  return {
    insetInlineStart: start,
    ...(box.top < innerHeight - box.bottom
      ? { top: `min(${box.bottom}px, ${FURTHEST})` }
      : { bottom: `min(${innerHeight - box.top}px, ${FURTHEST})` }),
  };
}
