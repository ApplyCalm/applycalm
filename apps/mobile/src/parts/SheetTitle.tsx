import { MOST } from "../theme/tokens.ts";
import { Words } from "./Words.tsx";

/** What a sheet is about, at its top. */
export function SheetTitle({ children }: { readonly children: string }) {
  return (
    <Words size="heading" weight="strong" heading maxFontSizeMultiplier={MOST.title}>
      {children}
    </Words>
  );
}
