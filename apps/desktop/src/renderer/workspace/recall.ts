// Brings back what the person sent before in this application, as T3 Code's prompt history does
// (composerPromptHistory.ts). It starts only from an empty box, so it replaces nothing they typed,
// and a change to what came back makes it a draft of its own.
import type { MenuKeyPress } from "./slash-commands.ts";

export interface SentWords {
  /** Names the message, as its place changes when others come. */
  readonly id: string;
  readonly text: string;
}

/** The message in the box, until the person changes it. */
export type Recalled = SentWords;

interface Sent {
  readonly text: string;
  readonly sentAt: string;
  /** The application whose agent wrote it. */
  readonly by?: number | undefined;
}

/**
 * The person's own words in `messages` to go back through, the first first. A repeat right after
 * counts once.
 */
export function sentWords(messages: readonly Sent[]): readonly SentWords[] {
  const sent = messages.flatMap(({ text, sentAt, by }) => {
    const words = text.trim();
    return words === "" || by !== undefined ? [] : [{ id: `${sentAt} ${words}`, text: words }];
  });
  return sent.filter(({ text }, at) => text !== sent[at + 1]?.text);
}

interface Now {
  readonly text: string;
  readonly recalled: Recalled | undefined;
}

/** What the box holds after a step `way` through `sent`, or nothing when there is no step. */
export function step(
  sent: readonly SentWords[],
  now: Now,
  way: "back" | "forward",
): Now | undefined {
  const recalled = now.recalled?.text === now.text ? now.recalled : undefined;
  if (recalled === undefined && (now.text !== "" || way === "forward")) return undefined;
  const at = recalled === undefined ? sent.length : sent.findIndex(({ id }) => id === recalled.id);
  if (at === -1) return undefined;
  const next = sent[way === "back" ? at - 1 : at + 1];
  if (next !== undefined) return { text: next.text, recalled: next };
  return way === "back" ? undefined : { text: "", recalled: undefined };
}

/** Which way a key press goes. One held with another key, or an input method's, goes neither. */
export function recallKey(press: MenuKeyPress): "back" | "forward" | undefined {
  const { key, shiftKey, altKey, metaKey, ctrlKey, isComposing, keyCode } = press;
  if (shiftKey || altKey || metaKey || ctrlKey || isComposing || keyCode === 229) return undefined;
  if (key === "ArrowUp") return "back";
  return key === "ArrowDown" ? "forward" : undefined;
}
