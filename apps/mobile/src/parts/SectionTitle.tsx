import { Outside } from "./Outside.tsx";
import { Words } from "./Words.tsx";

interface SectionTitleProps {
  /** It names one card of a group that has a name of its own, so its words are lighter. */
  readonly within?: boolean;
  readonly children: string;
}

/** The name of a group, over its card. */
export function SectionTitle({ within = false, children }: SectionTitleProps) {
  return (
    <Outside>
      <Words size="small" weight={within ? "regular" : "strong"} tone="inkMuted" heading>
        {children}
      </Words>
    </Outside>
  );
}
