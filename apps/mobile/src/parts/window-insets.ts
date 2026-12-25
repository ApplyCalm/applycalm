import { createContext, use } from "react";
import { type EdgeInsets, useSafeAreaInsets } from "react-native-safe-area-context";

/** The window's own edges, where a screen has a bar of its own and measures only the room over it. */
export const WindowInsets = createContext<EdgeInsets | undefined>(undefined);

/** The edges of the whole window, for what lies over every bar of the app. */
export function useWindowInsets(): EdgeInsets {
  const own = useSafeAreaInsets();
  return use(WindowInsets) ?? own;
}
