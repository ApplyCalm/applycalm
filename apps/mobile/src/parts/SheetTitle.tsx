import { MOST } from "../theme/tokens.ts";
import { Words } from "./Words.tsx";

export function SheetTitle({ children }: { readonly children: string }) {
  return (
    <Words size="heading" weight="strong" heading maxFontSizeMultiplier={MOST.title}>
      {children}
    </Words>
  );
}
