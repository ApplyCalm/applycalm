import type { ComponentProps } from "react";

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
      {text}
    </span>
  );
}
