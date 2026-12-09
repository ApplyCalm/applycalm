import { useCallback, useRef } from "react";

const nothing = (): void => undefined;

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
      (part): part is HTMLElement =>
        part instanceof HTMLElement && !part.contains(shown) && !part.inert,
    );
    for (const part of behind) part.inert = true;
    release.current = () => {
      for (const part of behind) part.inert = false;
      release.current = nothing;
    };
    return () => release.current();
  }, []);
  return { hold, release: () => release.current() };
}
