import { ChevronDown, ChevronUp, Minus, Plus } from "lucide-react";
import {
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { openPdf, type PDFDocumentProxy } from "@applycalm/resume-engine/pdf-view";
import { Button, FOCUS, IconButton } from "@applycalm/ui";
import { useLanguage } from "../i18n.ts";
import { onMac } from "../shortcuts.ts";
import { asksFind } from "../workspace/thread-find.ts";
import { PdfBox } from "./PdfBox.tsx";
import { PdfFind, usePdfFind } from "./PdfFind.tsx";
import {
  currentPdfPage,
  type PdfAnchor,
  pdfAnchoredTop,
  PDF_MAX_ZOOM,
  PDF_MIN_ZOOM,
  pdfPageOffsets,
  pdfPageScrollTop,
  pdfPageWidth,
  pdfZoomAnchor,
  stepPdfZoom,
} from "./pdf-layout.ts";
import { PdfPage } from "./PdfPage.tsx";

// More pages than any CV has. A PDF past it is not shown, as T3 Code's viewer has its own limit.
const MOST_PAGES = 100;

/** The document, its pages' height over width, and the first page's width at scale 1. */
interface Shape {
  readonly pdf: PDFDocumentProxy;
  readonly ratios: readonly number[];
  readonly pageWidth: number;
}

type Opened = { readonly state: "opening" } | { readonly state: "failed" } | Shape;

/** Opens the PDF and measures its pages. A page that fails to draw fails the whole viewer. */
function useOpened(bytes: Uint8Array): [Opened, (error: unknown) => void] {
  const [opened, setOpened] = useState<Opened>({ state: "opening" });
  useEffect(() => {
    const task = openPdf(bytes);
    let live = true;
    const open = async (): Promise<void> => {
      const pdf = await task.promise;
      if (pdf.numPages > MOST_PAGES) throw new Error(`The PDF has ${pdf.numPages} pages.`);
      const sizes = await Promise.all(
        Array.from({ length: pdf.numPages }, async (_, at) =>
          (await pdf.getPage(at + 1)).getViewport({ scale: 1 }),
        ),
      );
      const [first] = sizes;
      if (first === undefined) throw new Error("The PDF has no pages.");
      if (live)
        setOpened({
          pdf,
          ratios: sizes.map((size) => size.height / size.width),
          pageWidth: first.width,
        });
    };
    open().catch((error: unknown) => {
      if (!live) return;
      console.error(error);
      setOpened({ state: "failed" });
    });
    return () => {
      live = false;
      void task.destroy();
    };
  }, [bytes]);
  const failed = useCallback((error: unknown) => {
    console.error(error);
    setOpened({ state: "failed" });
  }, []);
  return [opened, failed];
}

/** The width of `view`, as it changes. */
function useWidthOf(view: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = view.current;
    if (node === null) return undefined;
    const update = (): void => setWidth(node.clientWidth);
    update();
    const watch = new ResizeObserver(update);
    watch.observe(node);
    return () => watch.disconnect();
  }, [view]);
  return width;
}

/** The pages laid out at the zoom, and the page in view, kept in place as the zoom changes. */
function useLayout(shape: Shape, view: RefObject<HTMLDivElement | null>) {
  const viewWidth = useWidthOf(view);
  const [zoom, setZoom] = useState<number | null>(null);
  const [top, setTop] = useState(0);
  const { scale, width } = pdfPageWidth(viewWidth, shape.pageWidth, zoom);
  const offsets = pdfPageOffsets(shape.ratios, width);
  const count = shape.ratios.length;
  const anchor = useRef<{ readonly at: PdfAnchor; readonly width: number } | null>(null);
  useLayoutEffect(() => {
    const kept = anchor.current;
    anchor.current = null;
    if (kept === null || kept.width === width) return;
    view.current?.scrollTo({ top: pdfAnchoredTop(offsets, kept.at, kept.width, width) });
  });
  const changeZoom = (next: number | null): void => {
    anchor.current = { at: pdfZoomAnchor(offsets, count, top), width };
    setZoom(next);
  };
  const showPage = (index: number): void => {
    view.current?.scrollTo({ top: pdfPageScrollTop(offsets, index) });
  };
  const current = currentPdfPage(offsets, count, top);
  return { viewWidth, zoom, scale, width, offsets, count, current, setTop, changeZoom, showPage };
}

type Layout = ReturnType<typeof useLayout>;

/** The page in view of how many, a step each way, and the zoom, as T3 Code's viewer has them. */
function Toolbar({ layout }: { readonly layout: Layout }) {
  const { t } = useTranslation();
  const language = useLanguage();
  const { current, count, scale, zoom } = layout;
  const percent = new Intl.NumberFormat(language, { style: "percent" }).format(scale);
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1">
      <span data-part="pdf-page" aria-live="polite" className="me-auto text-small tabular-nums">
        {t("pdf.page", { at: current + 1, of: count })}
      </span>
      <IconButton
        icon={ChevronUp}
        name={t("pdf.previous")}
        disabled={current === 0}
        onClick={() => layout.showPage(current - 1)}
      />
      <IconButton
        icon={ChevronDown}
        name={t("pdf.next")}
        disabled={current + 1 >= count}
        onClick={() => layout.showPage(current + 1)}
      />
      <IconButton
        icon={Minus}
        name={t("pdf.zoomOut")}
        disabled={scale <= PDF_MIN_ZOOM}
        onClick={() => layout.changeZoom(stepPdfZoom(scale, -1))}
      />
      <Button
        kind="plain"
        size="small"
        aria-label={t("pdf.fitWidth")}
        onClick={() => layout.changeZoom(null)}
      >
        {zoom === null ? t("pdf.fitWidth") : percent}
      </Button>
      <IconButton
        icon={Plus}
        name={t("pdf.zoomIn")}
        disabled={scale >= PDF_MAX_ZOOM}
        onClick={() => layout.changeZoom(stepPdfZoom(scale, 1))}
      />
    </div>
  );
}

interface PagesProps {
  readonly shape: Shape;
  readonly layout: Layout;
  readonly query: string;
  readonly onFailed: (error: unknown) => void;
}

/** Every page in one column, on its paper, at the layout's width. A CV has few pages, so all draw. */
function Pages({ shape, layout, query, onFailed }: PagesProps) {
  const { offsets, width, viewWidth } = layout;
  return (
    <div className="relative" style={{ height: offsets.at(-1), minWidth: width + 32 }}>
      {shape.ratios.map((ratio, index) => (
        <div
          // The pages are the PDF's, in its order, which never changes while it is open.
          key={index}
          data-paper=""
          data-page={index}
          dir="ltr"
          className="absolute bg-paper shadow-sheet"
          style={{
            top: offsets[index],
            insetInlineStart: Math.max(16, (viewWidth - width) / 2),
            width,
            height: width * ratio,
          }}
        >
          <PdfPage pdf={shape.pdf} index={index} width={width} query={query} onFailed={onFailed} />
        </div>
      ))}
    </div>
  );
}

interface ViewerProps {
  readonly bytes: Uint8Array;
  /** The file's name, which names the pages' region. */
  readonly name: string;
}

/**
 * T3 Code's PDF viewer (PdfViewer.tsx) for the CV an application saved: its pages in one column
 * with a step each way and the zoom, and the shortcut for find, which marks the words and moves
 * to each page that holds them.
 */
export function PdfViewer({ bytes, name }: ViewerProps) {
  const [opened, failed] = useOpened(bytes);
  if (!("pdf" in opened)) return <PdfBox state={opened.state} />;
  return <OpenViewer shape={opened} name={name} onFailed={failed} />;
}

interface OpenProps {
  readonly shape: Shape;
  readonly name: string;
  readonly onFailed: (error: unknown) => void;
}

function OpenViewer({ shape, name, onFailed }: OpenProps) {
  const { t } = useTranslation();
  const view = useRef<HTMLDivElement>(null);
  const layout = useLayout(shape, view);
  const find = usePdfFind(shape.pdf, layout.showPage, view);
  const keys = (event: KeyboardEvent<HTMLDivElement>): void => {
    const press = event.nativeEvent;
    if (event.defaultPrevented || press.isComposing || press.keyCode === 229) return;
    if (find.open && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      find.close();
      return;
    }
    if (!asksFind(press, onMac())) return;
    event.preventDefault();
    event.stopPropagation();
    find.ask();
  };
  return (
    <div data-pdf="" data-state="open" onKeyDown={keys} className="flex min-h-0 flex-col gap-2">
      <Toolbar layout={layout} />
      <div className="relative flex min-h-0 flex-col">
        {find.open ? <PdfFind find={find} /> : null}
        <div
          ref={view}
          role="region"
          aria-label={t("pdf.region", { name })}
          // The region scrolls with the arrow keys and Space, as T3 Code's does.
          tabIndex={0}
          onScroll={(event) => layout.setTop(event.currentTarget.scrollTop)}
          className={`h-screen min-h-0 overflow-auto rounded-card bg-sunken ${FOCUS}`}
        >
          <Pages shape={shape} layout={layout} query={find.query} onFailed={onFailed} />
        </div>
      </div>
    </div>
  );
}
