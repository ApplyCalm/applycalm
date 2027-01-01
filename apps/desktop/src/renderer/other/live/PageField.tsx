// The text field nobody sees, which takes what the person types for the field in the picture. The
// system's own ways to write, as of Japanese, work in it, and it stands where the person clicked, so
// what they offer shows there. A password has a field of its own, which no such way learns, once the
// other computer said that the field is one. That field is no good before its word, as macOS would
// change an Arabic keyboard to a Latin one at each click.
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { Point } from "@applycalm/core/phone-side/live/lie";
import {
  type ChangeEvent,
  type CompositionEvent,
  type FocusEvent,
  type RefObject,
  type SyntheticEvent,
  useLayoutEffect,
  useRef,
} from "react";
import { useTranslation } from "react-i18next";

type Field = HTMLInputElement | HTMLTextAreaElement;

interface PageFieldProps {
  readonly page: LivePage;
  /** What it holds now. */
  readonly typing: string;
  readonly secret: boolean;
  readonly at: Point;
  /** What holds the field and the picture. A page's field takes the focus only from there. */
  readonly stage: RefObject<HTMLElement | null>;
}

/** All that is typed goes in at the end, as the page knows nothing of this field's own cursor. */
function toEnd(field: Field): void {
  const { length } = field.value;
  if (field.selectionStart !== length || field.selectionEnd !== length)
    field.setSelectionRange(length, length);
}

const LOOK =
  "pointer-events-none absolute size-px resize-none border-0 bg-transparent p-0 opacity-0 outline-none";

export function PageField({ page, typing, secret, at, stage }: PageFieldProps) {
  const { t } = useTranslation();
  const field = useRef<Field>(null);
  const composing = useRef(false);
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (focused === document.body || stage.current?.contains(focused))
      field.current?.focus({ preventScroll: true });
  }, [stage]);
  const own = {
    "data-part": "page-field",
    "aria-label": t("other.page.typing"),
    className: LOOK,
    style: { insetInlineStart: at.x, top: at.y },
    value: typing,
    autoComplete: "off",
    autoCorrect: "off",
    autoCapitalize: "off",
    spellCheck: false,
    onChange: ({ target }: ChangeEvent<Field>) => page.types(target.value),
    onSelect: ({ currentTarget }: SyntheticEvent<Field>) => {
      if (!composing.current) toEnd(currentTarget);
    },
    onCompositionStart: () => {
      composing.current = true;
    },
    onCompositionEnd: ({ currentTarget }: CompositionEvent<Field>) => {
      composing.current = false;
      toEnd(currentTarget);
    },
    // A person who copies from another app comes back to this field. One who goes elsewhere in this
    // app is done with it.
    onBlur: ({ currentTarget }: FocusEvent<Field>) => {
      if (document.activeElement !== currentTarget) page.stopsTyping();
    },
  } as const;
  return secret ? (
    <input
      {...own}
      type="password"
      ref={(shown) => {
        field.current = shown;
      }}
    />
  ) : (
    <textarea
      {...own}
      ref={(shown) => {
        field.current = shown;
      }}
    />
  );
}
