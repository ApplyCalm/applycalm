// How the bar over a screen looks, on every stack of the app.
import type { NativeStackNavigationOptions } from "@react-navigation/native-stack";
import { Platform } from "react-native";
import { type Colours, MOST, SIZE, WEIGHT } from "./theme/tokens.ts";

export const barOptions = (colours: Colours, dark: boolean): NativeStackNavigationOptions => ({
  headerStyle: { backgroundColor: colours.sunken },
  headerShadowVisible: false,
  headerTintColor: colours.ink,
  headerTitleAlign: "center",
  headerTitleStyle: { color: colours.ink, fontSize: SIZE.body, fontWeight: WEIGHT.strong },
  headerBackButtonDisplayMode: "minimal",
  contentStyle: { backgroundColor: colours.sunken },
  // An iPhone asks each screen, and would take the phone's own look and not the app's.
  statusBarStyle: dark ? "light" : "dark",
});

/** The first page of a tab has a large title. Android has none, so the page draws it (parts/Page.tsx).
 * An iPhone draws it under the bar's ground, which has to be clear until the page is scrolled, and at
 * the size it is given, so the phone's text size is counted in here. */
export const largeOptions = (colours: Colours, fontScale: number): NativeStackNavigationOptions =>
  Platform.OS === "ios"
    ? {
        headerLargeTitleEnabled: true,
        headerLargeTitleShadowVisible: false,
        headerLargeStyle: { backgroundColor: "transparent" },
        headerLargeTitleStyle: {
          color: colours.ink,
          fontSize: Math.round(SIZE.large * Math.min(fontScale, MOST.large)),
          fontWeight: WEIGHT.bold,
        },
      }
    : { headerShown: false };
