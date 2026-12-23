import { useEffect, useState } from "react";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import type { SheetScale } from "../../shared/cv-sheet.ts";
import { scaleFor } from "./card-scale.ts";

/** The picture drawn of one CV, or that it could not be drawn. */
export type Drawn =
  | { readonly of: PrintableCv; readonly picture: string }
  | { readonly of: PrintableCv; readonly failed: true };

type Draw = (cv: PrintableCv) => Promise<string>;

/** Draws each CV once, however many ask for it. One that could not be drawn is tried again. */
function once(draw: Draw): Draw {
  const pictures = new WeakMap<PrintableCv, Promise<string>>();
  return async (cv) => {
    const drawing = pictures.get(cv) ?? draw(cv);
    pictures.set(cv, drawing);
    try {
      return await drawing;
    } catch (error) {
      pictures.delete(cv);
      throw error;
    }
  };
}

/** Draws the CV's page at one scale. A card and the preview that ask for the same share it. */
const pageAt = (scale: SheetScale): Draw => once((cv) => window.applycalm.cvSheet({ cv, scale }));

/** The square at the top of the page, half as wide as it, on the side the CV's lines start at. */
const cornerOf = (page: Draw): Draw =>
  once(async (cv) => {
    const image = new Image();
    image.src = await page(cv);
    await image.decode();
    const side = Math.floor(image.naturalWidth / 2);
    const canvas = document.createElement("canvas");
    canvas.width = side;
    canvas.height = side;
    const pen = canvas.getContext("2d");
    if (pen === null) throw new Error("The page has no canvas to cut a picture on");
    pen.drawImage(image, cv.direction === "rtl" ? side - image.naturalWidth : 0, 0);
    return canvas.toDataURL();
  });

const page = pageAt(2);
const CORNERS: Record<SheetScale, Draw> = {
  2: cornerOf(page),
  1: cornerOf(pageAt(1)),
  0.5: cornerOf(pageAt(0.5)),
};

/** The last picture drawn, which is of another CV until this one's is there. */
function useDrawn(cv: PrintableCv, draw: Draw | undefined): Drawn | undefined {
  const [drawn, setDrawn] = useState<Drawn | undefined>(undefined);
  useEffect(() => {
    if (draw === undefined) return undefined;
    let open = true;
    const show = async () => {
      try {
        const picture = await draw(cv);
        if (open) setDrawn({ of: cv, picture });
      } catch (error) {
        // The page says it could not be drawn. The cause goes to the console.
        console.error(error);
        if (open) setDrawn({ of: cv, failed: true });
      }
    };
    void show();
    return () => {
      open = false;
    };
  }, [cv, draw]);
  return drawn;
}

/** The CV's printed page. */
export const usePicture = (cv: PrintableCv): Drawn | undefined => useDrawn(cv, page);

/**
 * The top corner of the CV's printed page, drawn for a card `width` of the screen's own pixels
 * wide. Nothing is drawn until the card has a width.
 */
export const useCorner = (cv: PrintableCv, width: number | undefined): Drawn | undefined =>
  useDrawn(cv, width === undefined ? undefined : CORNERS[scaleFor(width)]);
