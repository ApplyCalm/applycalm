// Draws the pictures of a page of the other computer, each over the one before (live-page.ts).
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { Frame, PageShown } from "@applycalm/core/phone-side/live/page-shown";
import { type RefObject, useEffect, useRef } from "react";

/** Draws `frame` in `canvas`, unless `late` says that nobody waits for it any more. */
async function draws(
  canvas: HTMLCanvasElement | null,
  { picture }: Frame,
  late: () => boolean,
): Promise<void> {
  const jpeg = new Blob([new Uint8Array(picture.jpeg)], { type: "image/jpeg" });
  const bitmap = await createImageBitmap(jpeg);
  if (canvas !== null && !late()) {
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
  }
  bitmap.close();
}

/** The canvas that holds the newest picture. The other computer sends the next once this drew one. */
export function usePicture(
  page: LivePage,
  { coming }: Pick<PageShown, "coming">,
): RefObject<HTMLCanvasElement | null> {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (coming === undefined) return undefined;
    let over = false;
    const drew = (broken: boolean) => {
      if (!over) page.drew(coming.key, broken);
    };
    draws(canvas.current, coming, () => over).then(
      () => drew(false),
      // A picture that can't be read is left out, and the page sends another.
      () => drew(true),
    );
    return () => {
      over = true;
    };
  }, [page, coming]);
  return canvas;
}
