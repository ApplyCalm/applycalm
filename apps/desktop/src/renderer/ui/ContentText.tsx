import type { ComponentProps } from "react";

/**
 * A paragraph in whichever language its writer chose, such as a profile entry or a site's
 * question. Its words run in their own direction, and it starts at the page's start edge.
 * Chromium knows match-parent only by its -webkit- name.
 */
export function ContentText({ className = "", ...rest }: ComponentProps<"p">) {
  return <p {...rest} dir="auto" className={`[text-align:-webkit-match-parent] ${className}`} />;
}
