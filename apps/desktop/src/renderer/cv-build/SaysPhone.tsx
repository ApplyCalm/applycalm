import { Fragment } from "react";

const PHONES = /(\+?\d[\d ()./-]{5,}\d)/u;

/** `text` with each phone number from left to right, as one starts with its + in Arabic too. */
export function SaysPhone({ text }: { readonly text: string }) {
  return text.split(PHONES).map((part, at) =>
    // Every second part is one the pattern caught, and parts can repeat.
    at % 2 === 1 ? (
      <bdi key={`${at} ${part}`} dir="ltr">
        {part}
      </bdi>
    ) : (
      <Fragment key={`${at} ${part}`}>{part}</Fragment>
    ),
  );
}
