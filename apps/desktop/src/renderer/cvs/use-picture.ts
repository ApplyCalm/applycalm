import { useEffect, useState } from "react";
import type { PrintableCv } from "@applycalm/resume-engine/print";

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

// A template's card and the sheet under it show one CV, which the main process draws once.
const page = once((cv) => window.applycalm.cvSheet(cv));

// How many times smaller than on the page each picture for a card is.
const SHRUNK = [1, 2, 4];

/**
 * The square at the top of the page, half as wide as the page, on the side the CV's lines start at.
 * It comes at three sizes, as a srcset. The browser skips rows when it makes a picture more than
 * twice as small, and thin lines with them.
 */
const corner = once(async (cv) => {
  const image = new Image();
  image.src = await page(cv);
  await image.decode();
  const side = Math.floor(image.naturalWidth / 2);
  const from = cv.direction === "rtl" ? image.naturalWidth - side : 0;
  const sizes = SHRUNK.map(async (times) => {
    const width = Math.round(side / times);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = width;
    const small = await createImageBitmap(image, from, 0, side, side, {
      resizeWidth: width,
      resizeHeight: width,
      resizeQuality: "high",
    });
    const pen = canvas.getContext("bitmaprenderer");
    if (pen === null) throw new Error("The page has no canvas to shrink a picture on");
    pen.transferFromImageBitmap(small);
    return `${canvas.toDataURL()} ${width}w`;
  });
  return (await Promise.all(sizes)).join(", ");
});

/** The last picture drawn, which is of another CV until this one's is there. */
function useDrawn(cv: PrintableCv, draw: Draw): Drawn | undefined {
  const [drawn, setDrawn] = useState<Drawn | undefined>(undefined);
  useEffect(() => {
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

/** The top corner of the CV's printed page, as a srcset for a small square picture. */
export const useCorner = (cv: PrintableCv): Drawn | undefined => useDrawn(cv, corner);
