import { useSyncExternalStore } from "react";

const watchShown = (heard: () => void) => {
  document.addEventListener("visibilitychange", heard);
  return () => document.removeEventListener("visibilitychange", heard);
};

/** Whether the person can see the window, which they may have closed, minimized or covered. */
export const usePageShown = (): boolean =>
  useSyncExternalStore(watchShown, () => document.visibilityState === "visible");
