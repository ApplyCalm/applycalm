const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The letter an account's mark shows. An Arabic name's article "ال" is skipped, as many share it. */
export const initialOf = (name: string): string =>
  letters
    .segment(name.trim().replace(/^ال(?=\p{L}{2})/u, ""))
    .containing(0)
    ?.segment.toUpperCase() ?? "";
