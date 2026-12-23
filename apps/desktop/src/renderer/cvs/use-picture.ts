import { useEffect, useState } from "react";
import type { PrintableCv } from "@applycalm/resume-engine/print";

/** The picture the main process drew for one CV, or that it could not draw it. */
export type Drawn =
  | { readonly of: PrintableCv; readonly picture: string }
  | { readonly of: PrintableCv; readonly failed: true };

// A template's card and the sheet under it show one CV, which is drawn once.
const pictures = new WeakMap<PrintableCv, Promise<string>>();

function pictureOf(cv: PrintableCv): Promise<string> {
  const known = pictures.get(cv);
  if (known !== undefined) return known;
  const drawing = window.applycalm.cvSheet(cv);
  pictures.set(cv, drawing);
  return drawing;
}

/** The last picture drawn, which is of another CV until this one's is there. */
export function usePicture(cv: PrintableCv): Drawn | undefined {
  const [drawn, setDrawn] = useState<Drawn | undefined>(undefined);
  useEffect(() => {
    let open = true;
    const draw = async () => {
      try {
        const picture = await pictureOf(cv);
        if (open) setDrawn({ of: cv, picture });
      } catch (error) {
        // The page says it could not be drawn, and the next to show it tries again. The cause goes
        // to the console.
        console.error(error);
        pictures.delete(cv);
        if (open) setDrawn({ of: cv, failed: true });
      }
    };
    void draw();
    return () => {
      open = false;
    };
  }, [cv]);
  return drawn;
}
