// What the agent wants to write in the files it asks to change, in one text for its card.
import type { AskChange } from "@applycalm/harness-bridge/asks";
import { plainPath } from "./approval-text.ts";

/**
 * The text that changes in `changes`, each file's under its path when there are several, or nothing
 * when no text does. Every line of a diff starts with its mark, so none can pass for a path.
 */
export function changedText(changes: readonly AskChange[]): string | undefined {
  const texts = changes.map(({ path, diff }) => ({ path: plainPath(path), diff }));
  if (texts.every(({ diff }) => diff === "")) return undefined;
  if (texts.length === 1) return texts[0]?.diff;
  return texts.map(({ path, diff }) => (diff === "" ? path : `${path}\n${diff}`)).join("\n\n");
}
