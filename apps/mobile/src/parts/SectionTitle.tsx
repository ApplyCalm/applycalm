import { Outside } from "./Outside.tsx";
import { Words } from "./Words.tsx";

/** The name of a group, over its card. */
export function SectionTitle({ children }: { readonly children: string }) {
  return (
    <Outside>
      <Words size="small" weight="strong" tone="inkMuted" heading>
        {children}
      </Words>
    </Outside>
  );
}
