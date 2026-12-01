import type { LucideIcon } from "lucide-react";

interface IconProps {
  readonly icon: LucideIcon;
  /** An icon that points along the line, such as an arrow, is mirrored in Arabic. */
  readonly pointing?: boolean;
  readonly className?: string;
}

/** An icon from the one set, at its one size and stroke (DESIGN.md, Standing rules). */
export function Icon({ icon: Glyph, pointing = false, className = "" }: IconProps) {
  const mirror = pointing ? "rtl:-scale-x-100" : "";
  return (
    <Glyph
      aria-hidden="true"
      strokeWidth={1.75}
      className={`size-4 shrink-0 ${mirror} ${className}`}
    />
  );
}
