// The script of the hidden page that draws one page of a PDF (main/pdf-page.ts). It has no preload
// script and no channel to the app: it fetches the PDF and posts the picture, and can do no more.
import { opening } from "@applycalm/resume-engine/pdf-lock";
import { isBrokenPdf, pageWords } from "@applycalm/resume-engine/pdf-text";
import type { PageDrawing } from "../shared/pdf-page.ts";

// An A4 page at 200 dots an inch, so its smallest type stays sharp at three times a phone's width.
const WIDTH = 1654;
// As the app's own viewer has it (PdfPage.tsx), so a page of any shape stays within memory.
const MOST_PIXELS = 8 * 1024 * 1024;
/** Longest side Chromium draws a canvas at. */
const LONGEST = 16_384;
/** One answer to a phone holds 4 MB. A page of a CV takes a tenth of this. */
const MOST_JPEG = 3 * 1024 * 1024;
const QUALITIES = [0.85, 0.6, 0.35];
const MOST_TEXT = 20_000;

type PdfPage = Awaited<ReturnType<Awaited<ReturnType<typeof opening>["promise"]>["getPage"]>>;

function jpegOf(canvas: HTMLCanvasElement): string {
  for (const quality of QUALITIES) {
    const jpeg = canvas.toDataURL("image/jpeg", quality).split(",")[1] ?? "";
    if (jpeg.length > 0 && jpeg.length <= MOST_JPEG) return jpeg;
  }
  throw new Error("The page's picture is too large to send.");
}

async function pictureOf(page: PdfPage) {
  const { width, height } = page.getViewport({ scale: 1 });
  const scale = Math.min(
    WIDTH / width,
    LONGEST / height,
    Math.sqrt(MOST_PIXELS / (width * height)),
  );
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  await page.render({ canvas, viewport }).promise;
  return { width: canvas.width, height: canvas.height, jpeg: jpegOf(canvas) };
}

async function draw(bytes: Uint8Array, number: number): Promise<PageDrawing> {
  const task = opening(bytes);
  try {
    const pdf = await task.promise;
    if (number > pdf.numPages) return "noPage";
    const page = await pdf.getPage(number);
    const text = (await pageWords(page)).slice(0, MOST_TEXT);
    return { pages: pdf.numPages, ...(await pictureOf(page)), text };
  } catch (error) {
    if (isBrokenPdf(error)) return "unreadable";
    return { failed: String(error) };
  }
}

const file = await fetch("file.pdf");
const number = Number(new URLSearchParams(location.search).get("page"));
const drawing = await draw(new Uint8Array(await file.arrayBuffer()), number);
await fetch("drawing", { method: "POST", body: JSON.stringify(drawing) });
