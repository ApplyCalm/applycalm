/** The row menu's size: tall enough for all its choices, and a longer list scrolls. */
export const MENU_SIZE = "w-64 max-h-132";
const FOLDER = "[data-part=folder-heading]";

/** Where the menu of the row around `anchor` opens: under the row or over it, whole in the window. */
export function menuPlace(anchor: HTMLElement) {
  const folder = anchor.closest(FOLDER);
  const box = (folder ?? anchor.closest("li") ?? anchor).getBoundingClientRect();
  // The furthest from an edge it may start and still show whole: its height and a gap. A folder's
  // menu has fewer choices.
  const furthest = `100% - ${folder ? 88 : 134} * var(--spacing)`;
  const start = document.dir === "rtl" ? innerWidth - box.right : box.x;
  return {
    insetInlineStart: start,
    ...(box.top < innerHeight - box.bottom
      ? { top: `min(${box.bottom}px, ${furthest})` }
      : { bottom: `min(${innerHeight - box.top}px, ${furthest})` }),
  };
}
