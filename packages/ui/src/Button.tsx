import type { LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { Icon } from "./Icon.tsx";

export type ButtonKind = "main" | "quiet" | "plain" | "remove" | "danger";

const KINDS: Record<ButtonKind, string> = {
  // An off main action loses its colour, as the message box's off send button does.
  main: "bg-action text-on-action hover:bg-action-lit disabled:bg-sunken disabled:text-line-strong",
  quiet:
    "border border-line-strong bg-raised text-ink hover:bg-lit disabled:text-line-strong disabled:hover:bg-raised",
  plain: "text-ink hover:bg-lit",
  // A Remove that asks first, at the foot of a form.
  remove: "border border-line-strong bg-raised text-danger hover:bg-lit",
  // The action that removes, once asked.
  danger: "bg-stop text-on-action hover:bg-stop-lit",
};

export const FOCUS = "outline-link focus-visible:outline-2 focus-visible:outline-offset-2";

/** "small" is the size of an Edit beside a row, as My profile's links to its forms are. */
const SIZES = {
  usual: "h-9 gap-2 px-3 text-body font-medium",
  small: "h-8 gap-1.5 px-2 text-small",
} as const;

interface ButtonProps extends ComponentProps<"button"> {
  readonly kind?: ButtonKind;
  readonly size?: keyof typeof SIZES;
  readonly icon?: LucideIcon;
  /** The icon points along the line, so it is mirrored in Arabic. */
  readonly pointing?: boolean;
}

/** A button with words, and an icon when it is a main action (DESIGN.md, Standing rules). */
export function Button({
  kind = "quiet",
  size = "usual",
  icon,
  pointing = false,
  children,
  className = "",
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex shrink-0 items-center rounded-control ${SIZES[size]} ${FOCUS} ${KINDS[kind]} ${className}`}
    >
      {icon === undefined ? null : <Icon icon={icon} pointing={pointing} />}
      {children}
    </button>
  );
}

interface IconButtonProps extends ComponentProps<"button"> {
  readonly icon: LucideIcon;
  /** The button's name, read aloud and shown on hover. */
  readonly name: string;
  readonly pointing?: boolean;
  /**
   * "main" fills it with the action colour, as the message box's send button once there is something
   * to send, "outlined" is that button before, and "danger" its Stop. "on" shows that what it opens
   * is open.
   */
  readonly kind?: "main" | "outlined" | "plain" | "danger" | "on";
  /** "round" is the message box's send and Stop, as T3 Code's composer has them. */
  readonly shape?: "square" | "round";
  /** "small" is a step of the turn rail, in the feed's inset. */
  readonly size?: "usual" | "small";
  /** The icon turns, and the button reads as busy, while its action is on its way. */
  readonly turning?: boolean;
}

const ICON_KINDS = {
  main: "bg-action text-on-action hover:bg-action-lit disabled:bg-sunken disabled:text-line-strong",
  outlined:
    "border border-line-strong bg-raised text-ink hover:bg-lit disabled:bg-raised disabled:text-line-strong",
  plain:
    "text-ink-muted hover:bg-lit hover:text-ink disabled:text-line-strong disabled:hover:bg-transparent",
  on: "bg-lit text-link",
  // An off Stop loses its colour as an off send button does.
  danger: `${KINDS.danger} disabled:bg-sunken disabled:text-line-strong`,
} as const;
const TURNING = "animate-spin motion-reduce:animate-none";

const ICON_SHAPES = { square: "rounded-control", round: "rounded-full" } as const;
const ICON_SIZES = { usual: "size-8", small: "size-5" } as const;

/** A button that shows only its icon. Its name is read aloud and shown on hover. */
export function IconButton({
  icon,
  name,
  pointing = false,
  kind = "plain",
  shape = "square",
  size = "usual",
  turning = false,
  className = "",
  ...rest
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      aria-busy={turning ? true : undefined}
      {...rest}
      className={`inline-grid ${ICON_SIZES[size]} shrink-0 place-items-center ${ICON_SHAPES[shape]} ${ICON_KINDS[kind]} ${FOCUS} ${className}`}
    >
      <Icon icon={icon} pointing={pointing} className={turning ? TURNING : ""} />
    </button>
  );
}
