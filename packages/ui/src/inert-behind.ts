import { useCallback, useRef } from "react";

const nothing = (): void => undefined;

/**
 * How many shown dialogs and lists hold each part of the page inert, so a list that closes as a
 * window opens leaves the page inert behind the window.
 */
const holds = new WeakMap<HTMLElement, number>();

/** Holds `part` inert, if no one else made it so. Answers whether it is held. */
function take(part: HTMLElement): boolean {
  const count = holds.get(part);
  if (count === undefined && part.inert) return false;
  holds.set(part, (count ?? 0) + 1);
  part.inert = true;
  return true;
}

/** Lets go of `part`, which stays inert while another dialog or list holds it. */
function letGo(part: HTMLElement): void {
  const count = (holds.get(part) ?? 1) - 1;
  if (count > 0) {
    holds.set(part, count);
    return;
  }
  holds.delete(part);
  part.inert = false;
}

/**
 * Makes the page behind a dialog inert while it shows, so nothing there takes the focus or is
 * read aloud. Base UI only hides it from screen readers. Answers with the release, which runs
 * before the dialog closes, so the focus can go back to the page.
 */
export function useInertBehind() {
  const release = useRef(nothing);
  const hold = useCallback((shown: HTMLElement | null) => {
    if (shown === null) return undefined;
    const behind = [...document.body.children].filter(
      (part): part is HTMLElement => part instanceof HTMLElement && !part.contains(shown),
    );
    const held = behind.filter(take);
    release.current = () => {
      for (const part of held) letGo(part);
      release.current = nothing;
    };
    return () => release.current();
  }, []);
  return { hold, release: () => release.current() };
}
