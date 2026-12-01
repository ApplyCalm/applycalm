import type { FrameData } from "./frame-data.ts";

const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** What the frame shows of the person: the first word of their name and its first letter. */
export function personOf(name: string | undefined): FrameData["person"] {
  const first = name?.trim().split(/\s+/u)[0];
  if (first === undefined || first === "") return undefined;
  const [letter] = letters.segment(first);
  return { first, initial: (letter?.segment ?? first).toLocaleUpperCase() };
}
