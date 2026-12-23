import { type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type PDFDocumentProxy,
  type PDFPageProxy,
  TextLayer,
} from "@applycalm/resume-engine/pdf-view";
import { type PdfTextItem, textItemsOf } from "@applycalm/resume-engine/pdf-lines";
import { year } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { inVisibleTime } from "../pdf-time.ts";
import { pdfFindHits } from "./pdf-find.ts";

// The most pixels a page's picture holds, as in T3 Code, so a zoomed page stays within memory.
const MOST_PIXELS = 8 * 1024 * 1024;

interface PdfPageProps {
  readonly pdf: PDFDocumentProxy;
  readonly index: number;
  /** The page's width on screen, in CSS pixels. */
  readonly width: number;
  /** The words find marks on the page. */
  readonly query: string;
  readonly onFailed: (error: unknown) => void;
}

type Painting = ReturnType<PDFPageProxy["render"]>;

/** A drawn page's text items, and the text layer's span for each, which find marks. */
interface Drawn {
  readonly items: readonly PdfTextItem[];
  readonly spans: readonly HTMLElement[];
}

/** Paints `page` at `width` off screen, then puts the picture in `canvas` whole, as T3 Code does. */
function paint(page: PDFPageProxy, width: number, canvas: HTMLCanvasElement) {
  const natural = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: width / natural.width });
  const ratio = Math.min(
    2,
    window.devicePixelRatio || 1,
    Math.sqrt(MOST_PIXELS / (viewport.width * viewport.height)),
  );
  // Resizing a canvas blanks it, so the page paints apart and replaces the old picture whole.
  const buffer = document.createElement("canvas");
  buffer.width = Math.ceil(viewport.width * ratio);
  buffer.height = Math.ceil(viewport.height * ratio);
  const task: Painting = page.render({
    canvas: buffer,
    viewport,
    transform: [ratio, 0, 0, ratio, 0, 0],
  });
  const show = async (): Promise<void> => {
    try {
      await task.promise;
      const context = canvas.getContext("2d");
      // A canvas the browser could not give memory to stays blank, which is a failed page.
      if (context === null) throw new Error(`Page ${page.pageNumber} has no canvas to draw on.`);
      canvas.width = buffer.width;
      canvas.height = buffer.height;
      context.drawImage(buffer, 0, 0);
    } finally {
      // The picture off screen holds up to 32 MB until it is let go, drawn or cancelled.
      buffer.width = 0;
    }
  };
  const shown = show();
  return { task, shown, viewport };
}

/** Draws the page and its text layer at `width`, and cancels both when either changes. */
function useDrawn(
  props: PdfPageProps,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  textRef: RefObject<HTMLDivElement | null>,
  setDrawn: (drawn: Drawn) => void,
) {
  const { pdf, index, width, onFailed } = props;
  useEffect(() => {
    const [canvas, text] = [canvasRef.current, textRef.current];
    if (canvas === null || text === null) return undefined;
    let cancelled = false;
    let painting: Painting | undefined;
    let layer: TextLayer | undefined;
    let loaded: PDFPageProxy | undefined;
    const draw = async (): Promise<void> => {
      const page = await pdf.getPage(index + 1);
      loaded = page;
      // The text is read before the paint starts, so no await lies between the paint and the
      // wait on it, where a cancel would leave its failure unheard.
      const content = await page.getTextContent();
      if (cancelled) return;
      const painted = paint(page, width, canvas);
      painting = painted.task;
      text.replaceChildren();
      text.style.setProperty("--total-scale-factor", String(painted.viewport.scale));
      text.removeAttribute("data-drawn");
      layer = new TextLayer({
        container: text,
        viewport: painted.viewport,
        textContentSource: content,
      });
      await Promise.all([painted.shown, layer.render()]);
      const items = textItemsOf(content.items);
      // Find marks the span of each item, so a layer that drew another count would mark wrong words.
      if (layer.textDivs.length !== items.length)
        throw new Error(
          `Page ${index + 1} drew ${layer.textDivs.length} spans for ${items.length} items.`,
        );
      if (cancelled) return;
      text.setAttribute("data-drawn", "");
      setDrawn({ items, spans: layer.textDivs });
    };
    // A page whose width changed or that closed cancels its drawing, which is no failure.
    inVisibleTime(draw()).catch((error: unknown) => {
      if (!cancelled) onFailed(error);
    });
    return () => {
      cancelled = true;
      painting?.cancel();
      layer?.cancel();
      void Promise.allSettled([painting?.promise]).then(() => loaded?.cleanup());
    };
  }, [pdf, index, width, onFailed, canvasRef, textRef, setDrawn]);
}

/** Marks the spans of the drawn page's items that hold the find words. */
function useMarks(drawn: Drawn | undefined, query: string) {
  useEffect(() => {
    if (drawn === undefined) return;
    const hits = pdfFindHits(drawn.items, query);
    drawn.spans.forEach((span, at) => span.toggleAttribute("data-match", hits[at] === true));
  }, [drawn, query]);
}

/** One page of the PDF: its picture, and over it the text a person can select and find. */
export function PdfPage(props: PdfPageProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState<Drawn | undefined>(undefined);
  useDrawn(props, canvas, text, setDrawn);
  useMarks(drawn, props.query);
  return (
    <>
      <canvas
        ref={canvas}
        aria-label={t("pdf.pageLabel", { number: year(props.index + 1, locale) })}
        className="block size-full"
      />
      <div ref={text} data-pdf-text="" />
    </>
  );
}
