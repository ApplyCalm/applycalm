import { Fragment } from "react";

const PHONES = /(\+?\p{Nd}[\p{Nd} ()./-]{5,}\p{Nd})/u;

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
