// What every part draws with: the colours in light or dark, and the language with its direction.
import { useColorScheme, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import { type Direction, isRightToLeft, type Language, languageOf } from "../languages.ts";
import { type Colours, COLOURS, SHADE, STEP_DONE } from "./tokens.ts";

const useTheme = () => (useColorScheme() === "dark" ? "dark" : "light");

export const useColours = (): Colours => COLOURS[useTheme()];
export const useShade = (): string => SHADE[useTheme()];
export const useStepDone = (): string => STEP_DONE[useTheme()];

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

/** The side the app's own lines start at. */
export const useDirection = (): Direction => (isRightToLeft(useLanguage()) ? "rtl" : "ltr");
