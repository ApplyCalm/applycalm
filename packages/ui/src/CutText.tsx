import type { ComponentProps } from "react";

/**
 * `text` for a line that is cut where it doesn't fit. A number at its end, as in "Engineer (2)",
 * stays whole after the cut, as it tells a copy from the one it was made from.
 */
export function NumberKept({ text }: { readonly text: string }) {
  const [, words, number] = /^(.*\S)(\s\(\d+\))$/u.exec(text) ?? [];
  if (words === undefined || number === undefined) return text;
  return (
    <span className="inline-flex max-w-full">
      <span className="truncate">{words}</span>
      <span className="shrink-0 whitespace-pre">{number}</span>
    </span>
  );
}

interface CutTextProps extends ComponentProps<"span"> {
  readonly text: string;
}

/**
 * Text that may be in either language, on one line. It sits at the page's start edge, and when
 * it does not fit it is cut at its own end, so a title in the other direction keeps its beginning.
 * Chromium knows match-parent only by its -webkit- name.
 */
export function CutText({ text, className = "", ...rest }: CutTextProps) {
  return (
    <span
      {...rest}
      dir="auto"
      className={`truncate [text-align:-webkit-match-parent] ${className}`}
    >
      <NumberKept text={text} />
    </span>
  );
}
