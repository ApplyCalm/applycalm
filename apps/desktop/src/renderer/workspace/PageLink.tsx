// A link to another page of the app, which looks as the buttons beside it.
import { FOCUS, Icon } from "@applycalm/ui";
import type { LucideIcon } from "lucide-react";
import { useFrameData } from "../frame/frame-data.ts";

const SIZES = {
  usual: "min-h-9 gap-2 px-3 text-body font-medium",
  small: "min-h-8 gap-1.5 px-2 text-small",
} as const;

export interface PageLinkProps {
  readonly icon?: LucideIcon | undefined;
  readonly size?: keyof typeof SIZES;
  /** The page, such as `applications`. */
  readonly to: string;
  readonly words: string;
}

export function PageLink({ icon, size = "small", to, words }: PageLinkProps) {
  const { base } = useFrameData();
  return (
    <a
      href={`${base}${to}`}
      className={`inline-flex w-fit items-center rounded-control border border-line-strong bg-raised text-ink ${SIZES[size]} hover:bg-lit ${FOCUS}`}
    >
      {icon === undefined ? null : <Icon icon={icon} />}
      {words}
    </a>
  );
}
