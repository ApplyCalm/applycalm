// The light or dark the app opens in, as the person chose it.
import type { NativeTheme } from "electron";

/**
 * Opens the app in `appearance`. Electron on Linux knows a dark desktop theme as it starts and
 * counts it only once the source changes. Without a change the app is light on a dark desktop, such
 * as XFCE, whose portal tells no appearance.
 */
export function openIn(
  theme: Pick<NativeTheme, "themeSource">,
  appearance: NativeTheme["themeSource"],
  platform: NodeJS.Platform,
): void {
  if (platform === "linux" && appearance === "system") theme.themeSource = "light";
  theme.themeSource = appearance;
}
