// A link to another page of the app, which looks as the buttons beside it.
import { FOCUS, Icon } from "@applycalm/ui";
import type { LucideIcon } from "lucide-react";
import type { MouseEvent } from "react";
import { useFrameData } from "../frame/frame-data.ts";

const SIZES = {
  usual: "min-h-9 gap-2 px-3 text-body font-medium",
  small: "min-h-8 gap-1.5 px-2 text-small",
} as const;

const KINDS = {
  // Edged in its own colour, so it is as large as the quiet ones beside it.
  main: "border border-action bg-action text-on-action hover:border-action-lit hover:bg-action-lit",
  quiet: "border border-line-strong bg-raised text-ink hover:bg-lit",
} as const;

export interface PageLinkProps {
  readonly icon?: LucideIcon | undefined;
  /** The icon points the way the text runs, so it flips in Arabic. */
  readonly pointing?: boolean;
  readonly kind?: keyof typeof KINDS;
  readonly size?: keyof typeof SIZES;
  /** The page, such as `applications`. */
  readonly to: string;
  readonly words: string;
  /** Words read aloud after them, which tell this link from another with the same words. */
  readonly detail?: string | undefined;
  /** Runs as the link is pressed, as a menu that holds it closes. */
  readonly onPress?: (event: MouseEvent<HTMLAnchorElement>) => void;
}

export function PageLink({
  icon,
  pointing = false,
  kind = "quiet",
  size = "small",
  to,
  words,
  detail,
  onPress,
}: PageLinkProps) {
  const { base } = useFrameData();
  return (
    <a
      href={`${base}${to}`}
      onClick={onPress}
      className={`inline-flex w-fit items-center rounded-control ${KINDS[kind]} ${SIZES[size]} ${FOCUS}`}
    >
      {icon === undefined ? null : <Icon icon={icon} pointing={pointing} />}
      {words}
      {detail === undefined ? null : <span className="sr-only"> {detail}</span>}
    </a>
  );
}
