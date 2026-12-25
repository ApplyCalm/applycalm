// How the bar over a screen looks, on every stack of the app.
import type { NativeStackNavigationOptions } from "@react-navigation/native-stack";
import { Platform } from "react-native";
import { type Colours, SIZE, WEIGHT } from "./theme/tokens.ts";

/** The navigation names Android's typeface itself, and of a named one React Native takes only the
 * regular and the bold. The bold of this one has the weight of the app's other headings. */
const FACE =
  Platform.OS === "android"
    ? { fontFamily: "sans-serif-light", fontWeight: WEIGHT.bold }
    : { fontWeight: WEIGHT.strong };

export const barOptions = (colours: Colours, dark: boolean): NativeStackNavigationOptions => ({
  headerStyle: { backgroundColor: colours.sunken },
  headerShadowVisible: false,
  headerTintColor: colours.ink,
  headerTitleAlign: "center",
  headerTitleStyle: { color: colours.ink, fontSize: SIZE.body, ...FACE },
  headerBackButtonDisplayMode: "minimal",
  contentStyle: { backgroundColor: colours.sunken },
  // An iPhone asks each screen, and would take the phone's own look and not the app's.
  statusBarStyle: dark ? "light" : "dark",
});
