// The colours and the face every part draws with: light or dark, and the language's own face.
import { useColorScheme, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { type Language, languageOf } from "../languages.ts";
import { type Colours, COLOURS, SHADE } from "./tokens.ts";

const useTheme = () => (useColorScheme() === "dark" ? "dark" : "light");

export const useColours = (): Colours => COLOURS[useTheme()];
export const useShade = (): string => SHADE[useTheme()];

/** From this text size on, a word can be wider than the room beside an icon. */
const HUGE_TEXT = 2;

/** How an icon and its text share a row: side by side, or the icon over the text once it is huge. */
export function useBeside(): "row" | "column" {
  return useWindowDimensions().fontScale >= HUGE_TEXT ? "column" : "row";
}

export function useLanguage(): Language {
  const { i18n } = useTranslation();
  return languageOf([i18n.language]);
}
