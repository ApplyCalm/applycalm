// What a printed CV draws on each page and where, for the tests that check a page's layout.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="../src/pdf-worker.d.ts" />
import { getDocument, OPS, type PDFPageProxy } from "pdfjs-dist/legacy/build/pdf.mjs";
import { WorkerMessageHandler } from "pdfjs-dist/legacy/build/pdf.worker.mjs";
import { textItemsOf } from "../src/pdf-lines.ts";

Object.assign(globalThis, { pdfjsWorker: { WorkerMessageHandler } });

/** A box on the page in points, from its bottom corner on the side x counts from. */
export interface Box {
  readonly x: readonly [from: number, to: number];
  readonly y: readonly [from: number, to: number];
}

export interface PrintedText extends Box {
  readonly text: string;
  /** The size of its type, in points. */
  readonly size: number;
}

export interface PrintedPage {
  readonly width: number;
  readonly height: number;
  readonly texts: readonly PrintedText[];
  /** The lines and the dots of the lists. */
  readonly shapes: readonly Box[];
}

type Matrix = readonly [number, number, number, number, number, number];

function numbersOf(value: unknown, count: number): readonly number[] {
  const numbers =
    Array.isArray(value) || value instanceof Float32Array ? Array.from<unknown>(value) : [];
  const read = numbers.filter((item) => typeof item === "number");
  if (read.length !== count) throw new Error(`Not ${count} numbers in the page's drawing`);
  return read;
}

function matrixOf(value: unknown): Matrix {
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = numbersOf(value, 6);
  return [a, b, c, d, e, f];
}

/** `inner` as it is drawn inside `outer`. */
const within = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [
  a * g + c * h,
  b * g + d * h,
  a * i + c * j,
  b * i + d * j,
  a * k + c * l + e,
  b * k + d * l + f,
];

const sorted = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);

/** Where a shape lands on the page. A CV's page turns nothing, so two corners say it. */
function placed([a, , , d, e, f]: Matrix, bounds: readonly number[]): Box {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = bounds;
  return { x: sorted(a * x0 + e, a * x1 + e), y: sorted(d * y0 + f, d * y1 + f) };
}

/** Every shape the page fills or strokes, whole, even where the page's edge cuts it. */
async function shapesOf(page: PDFPageProxy): Promise<Box[]> {
  const { fnArray, argsArray } = await page.getOperatorList();
  const shapes: Box[] = [];
  const kept: Matrix[] = [];
  let now: Matrix = [1, 0, 0, 1, 0, 0];
  fnArray.forEach((call, at) => {
    const args: unknown = argsArray[at];
    if (call === OPS.save) kept.push(now);
    else if (call === OPS.restore) now = kept.pop() ?? now;
    else if (call === OPS.transform) now = within(now, matrixOf(args));
    else if (call === OPS.constructPath && Array.isArray(args) && args[0] !== OPS.endPath)
      shapes.push(placed(now, numbersOf(args[2], 4)));
  });
  return shapes;
}

async function pageOf(page: PDFPageProxy): Promise<PrintedPage> {
  const [, , width = 0, height = 0] = page.view;
  const { items } = await page.getTextContent();
  const texts = textItemsOf(items)
    .filter((item) => item.str.trim() !== "")
    .map((item): PrintedText => {
      const [, , , , x = 0, y = 0] = item.transform;
      return { text: item.str, size: item.height, x: [x, x + item.width], y: [y, y + item.height] };
    });
  return { width, height, texts, shapes: await shapesOf(page) };
}

/** Every page of a printed CV, in order. */
export async function pagesOf(pdf: Uint8Array): Promise<PrintedPage[]> {
  const task = getDocument({ data: pdf.slice(), disableFontFace: true, useSystemFonts: false });
  try {
    const document = await task.promise;
    const pages: PrintedPage[] = [];
    for (let number = 1; number <= document.numPages; number += 1)
      pages.push(await pageOf(await document.getPage(number)));
    return pages;
  } finally {
    await task.destroy();
  }
}
