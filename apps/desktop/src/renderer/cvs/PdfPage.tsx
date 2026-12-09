import { type RefObject, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  type PDFDocumentProxy,
  type PDFPageProxy,
  TextLayer,
} from "@applycalm/resume-engine/pdf-view";
import { pdfFindMatchRuns } from "./pdf-find.ts";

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
    await task.promise;
    canvas.width = buffer.width;
    canvas.height = buffer.height;
    canvas.getContext("2d")?.drawImage(buffer, 0, 0);
    buffer.width = 0;
  };
  const shown = show();
  return { task, shown, viewport };
}

/** Draws the page and its text layer at `width`, and cancels both when either changes. */
function useDrawn(
  props: PdfPageProps,
  canvasRef: RefObject<HTMLCanvasElement | null>,
  textRef: RefObject<HTMLDivElement | null>,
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
      if (cancelled) return;
      const painted = paint(page, width, canvas);
      painting = painted.task;
      text.replaceChildren();
      text.style.setProperty("--total-scale-factor", String(painted.viewport.scale));
      text.removeAttribute("data-drawn");
      layer = new TextLayer({
        container: text,
        viewport: painted.viewport,
        textContentSource: page.streamTextContent(),
      });
      await Promise.all([painted.shown, layer.render()]);
      if (!cancelled) text.setAttribute("data-drawn", "");
    };
    // A page whose width changed or that closed cancels its drawing, which is no failure.
    draw().catch((error: unknown) => {
      if (!cancelled) onFailed(error);
    });
    return () => {
      cancelled = true;
      painting?.cancel();
      layer?.cancel();
      void Promise.allSettled([painting?.promise]).then(() => loaded?.cleanup());
    };
  }, [pdf, index, width, onFailed, canvasRef, textRef]);
}

/** Marks the text layer's runs that hold the find words, as PDF.js adds them. */
function useMarks(textRef: RefObject<HTMLDivElement | null>, query: string) {
  useEffect(() => {
    const text = textRef.current;
    if (text === null) return undefined;
    const mark = (): void => {
      const runs = Array.from(text.querySelectorAll('span[role="presentation"], br'));
      const hits = pdfFindMatchRuns(
        runs.map((run) =>
          run.tagName === "BR"
            ? { text: "\n", dir: "ltr" }
            : { text: run.textContent ?? "", dir: run.getAttribute("dir") ?? "ltr" },
        ),
        query,
      );
      runs.forEach((run, at) => run.toggleAttribute("data-match", hits[at] === true));
    };
    mark();
    const watch = new MutationObserver(mark);
    watch.observe(text, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [textRef, query]);
}

/** One page of the PDF: its picture, and over it the text a person can select and find. */
export function PdfPage(props: PdfPageProps) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  useDrawn(props, canvas, text);
  useMarks(text, props.query);
  return (
    <>
      <canvas
        ref={canvas}
        aria-label={t("pdf.pageLabel", { number: props.index + 1 })}
        className="block size-full"
      />
      <div ref={text} data-pdf-text="" />
    </>
  );
}
