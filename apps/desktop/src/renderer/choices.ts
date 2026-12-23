// The person's choices where the page reads them: what the style sheet follows is written on the
// page's root, and a component that needs one takes it from the context.
import { createContext } from "react";
import { type Choices, choicesOf, DEFAULT_CHOICES } from "../shared/choices.ts";

export const ChoicesContext = createContext<Choices>(DEFAULT_CHOICES);

/** Marks the page's root with the look the person chose, which `styles.css` draws. */
export function showChoices(settings: unknown): void {
  const { theme, textSize, contrast, motion } = choicesOf(settings);
  const { dataset } = document.documentElement;
  dataset["theme"] = theme;
  dataset["textSize"] = textSize;
  dataset["contrast"] = contrast;
  dataset["motion"] = motion;
}

/** Whether the page moves as little as it can, by the person's choice here or in their system. */
export const lessMotion = (): boolean =>
  document.documentElement.dataset["motion"] === "less" ||
  matchMedia("(prefers-reduced-motion: reduce)").matches;
