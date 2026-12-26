// A button that gives way to other controls can take a second click, which would press the control
// that came up in its place.

const PRESSES = ["pointerdown", "mousedown", "click", "auxclick"] as const;

/**
 * Keeps the pointer from pressing anything in `area`, where the button stood, until the pointer
 * leaves it or the caller lets go. Keys press as ever, and so does the pointer everywhere else.
 */
export function keepClear(area: DOMRect): () => void {
  const held = new AbortController();
  const letGo = () => held.abort();
  const over = ({ clientX, clientY }: MouseEvent) =>
    clientX >= area.left && clientX <= area.right && clientY >= area.top && clientY <= area.bottom;
  const pressed = (event: MouseEvent) => {
    // A click made by a key counts no presses.
    if (event.type === "click" && event.detail === 0) return;
    if (!over(event)) {
      letGo();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  const options = { capture: true, signal: held.signal };
  for (const press of PRESSES) window.addEventListener(press, pressed, options);
  const moved = (event: PointerEvent) => {
    if (!over(event)) letGo();
  };
  window.addEventListener("pointermove", moved, options);
  // The mouse can leave the window from inside the area. A finger leaves with every tap.
  const left = (event: PointerEvent) => {
    if (event.pointerType === "mouse") letGo();
  };
  document.documentElement.addEventListener("pointerleave", left, { signal: held.signal });
  return letGo;
}
