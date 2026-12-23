import { ChevronDown, ChevronUp, Minus, Plus } from "lucide-react";
import {
  type RefObject,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import type { PDFDocumentProxy } from "@applycalm/resume-engine/pdf-view";
import { Button, FOCUS, IconButton } from "@applycalm/ui";
import { percent, year } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { inTime } from "../pdf-time.ts";
import { onMac } from "../shortcuts.ts";
import { asksFind } from "../workspace/thread-find.ts";
import { PdfBox } from "./PdfBox.tsx";
import { PdfFind, usePdfFind } from "./PdfFind.tsx";
import {
  currentPdfPage,
  PDF_MAX_ZOOM,
  PDF_MIN_ZOOM,
  PDF_PAGE_GAP,
  pdfPageOffsets,
  pdfPageScrollTop,
  pdfPageWidth,
  pdfResizedScrollTop,
  stepPdfZoom,
  visiblePdfPages,
} from "./pdf-layout.ts";
import { openPdf } from "./pdf-open.ts";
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

/**
 * Opens the PDF and measures its pages. A page that fails to draw, or takes too long, fails the
 * whole viewer, and its workers end.
 */
function useOpened(bytes: Uint8Array): [Opened, (error: unknown) => void] {
  const [opened, setOpened] = useState<Opened>({ state: "opening" });
  const closing = useRef<() => void>(undefined);
  const failed = useCallback((error: unknown) => {
    console.error(error);
    closing.current?.();
    setOpened({ state: "failed" });
  }, []);
  useEffect(() => {
    let live = true;
    const fail = (error: unknown) => {
      if (live) failed(error);
    };
    const { task, close } = openPdf(bytes, fail);
    closing.current = close;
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
    inTime(open()).catch(fail);
    return () => {
      live = false;
      close();
    };
  }, [bytes, failed]);
  return [opened, failed];
}

/** The size of `view`, as it changes. */
function useSizeOf(view: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const node = view.current;
    if (node === null) return undefined;
    const update = (): void => setSize({ width: node.clientWidth, height: node.clientHeight });
    update();
    const watch = new ResizeObserver(update);
    watch.observe(node);
    return () => watch.disconnect();
  }, [view]);
  return size;
}

/**
 * The pages laid out at the zoom, the page in view and the pages near it, as T3 Code's viewer has
 * them. A new page width, from a zoom or the window, keeps the place in view on its page.
 */
function useLayout(shape: Shape, view: RefObject<HTMLDivElement | null>) {
  const size = useSizeOf(view);
  const [zoom, setZoom] = useState<number | null>(null);
  const { scale, width } = pdfPageWidth(size.width, shape.pageWidth, zoom);
  const [scrolled, setScrolled] = useState({ top: 0, width });
  const { ratios } = shape;
  const count = ratios.length;
  const offsets = pdfPageOffsets(ratios, width);
  const resized = scrolled.width !== width;
  const top = resized ? pdfResizedScrollTop(ratios, scrolled, width) : scrolled.top;
  useLayoutEffect(() => {
    if (resized) view.current?.scrollTo({ top });
  });
  const current = currentPdfPage(offsets, count, top);
  const showPage = (index: number): void => {
    view.current?.scrollTo({ top: pdfPageScrollTop(offsets, index) });
  };
  // A step to the end disables its button, so the focus goes to the pages, as in T3 Code.
  const keepFocus = (atEnd: boolean): void => {
    if (atEnd) view.current?.focus({ preventScroll: true });
  };
  return {
    viewWidth: size.width,
    zoom,
    scale,
    width,
    offsets,
    count,
    current,
    visible: visiblePdfPages(ratios, offsets, top, size.height),
    showPage,
    scrolled: (node: HTMLElement): void => setScrolled({ top: node.scrollTop, width }),
    stepPage: (delta: 1 | -1): void => {
      const next = current + delta;
      keepFocus(delta < 0 ? next <= 0 : next + 1 >= count);
      showPage(next);
    },
    stepZoom: (direction: 1 | -1): void => {
      const next = stepPdfZoom(scale, direction);
      keepFocus(direction < 0 ? next <= PDF_MIN_ZOOM : next >= PDF_MAX_ZOOM);
      setZoom(next);
    },
    fitWidth: (): void => {
      setZoom(null);
      view.current?.scrollTo({ left: 0 });
    },
  };
}

type Layout = ReturnType<typeof useLayout>;

/** The page in view of how many, a step each way, and the zoom, as T3 Code's viewer has them. */
function Toolbar({ layout }: { readonly layout: Layout }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { current, count, scale, zoom } = layout;
  const zoomed = percent(scale, locale);
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1">
      <span data-part="pdf-page" aria-live="polite" className="me-auto text-small tabular-nums">
        {t("pdf.page", { at: year(current + 1, locale), of: year(count, locale) })}
      </span>
      <IconButton
        icon={ChevronUp}
        name={t("pdf.previous")}
        disabled={current === 0}
        onClick={() => layout.stepPage(-1)}
      />
      <IconButton
        icon={ChevronDown}
        name={t("pdf.next")}
        disabled={current + 1 >= count}
        onClick={() => layout.stepPage(1)}
      />
      <IconButton
        icon={Minus}
        name={t("pdf.zoomOut")}
        disabled={scale <= PDF_MIN_ZOOM}
        onClick={() => layout.stepZoom(-1)}
      />
      <Button
        kind="plain"
        size="small"
        aria-label={zoom === null ? t("pdf.fitWidth") : t("pdf.zoomed", { percent: zoomed })}
        onClick={layout.fitWidth}
      >
        {zoom === null ? t("pdf.fitWidth") : zoomed}
      </Button>
      <IconButton
        icon={Plus}
        name={t("pdf.zoomIn")}
        disabled={scale >= PDF_MAX_ZOOM}
        onClick={() => layout.stepZoom(1)}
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

/** The pages near the view in one column, each on its paper at the layout's width, as in T3 Code. */
function Pages({ shape, layout, query, onFailed }: PagesProps) {
  const { offsets, width, viewWidth } = layout;
  const last = (offsets.at(-2) ?? PDF_PAGE_GAP) - PDF_PAGE_GAP;
  // The column reaches a view below the last page's top, so Next page can bring it to the top.
  const height = `max(${offsets.at(-1) ?? 0}px, calc(100% + ${last}px))`;
  return (
    <div className="relative" style={{ height, minWidth: width + 2 * PDF_PAGE_GAP }}>
      {layout.visible.map(({ index, ratio }) => (
        <div
          // The pages are the PDF's, in its order, which never changes while it is open.
          key={index}
          data-paper=""
          data-page={index}
          dir="ltr"
          className="absolute bg-paper shadow-sheet"
          style={{
            top: offsets[index],
            insetInlineStart: Math.max(PDF_PAGE_GAP, (viewWidth - width) / 2),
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

/**
 * Mod+F and the Escape that closes find, from anywhere in the dialog, as from anywhere in T3 Code's
 * panel: the dialog opens with the focus on its Close, and the keys reach the window first.
 */
function useKeys(root: RefObject<HTMLElement | null>, find: ReturnType<typeof usePdfFind>) {
  const keys = useEffectEvent((press: KeyboardEvent): void => {
    if (press.defaultPrevented || press.isComposing || press.keyCode === 229) return;
    const box = root.current?.closest('[role="dialog"]') ?? root.current;
    const target = press.target instanceof Node ? press.target : null;
    if (target !== document.body && (target === null || box?.contains(target) !== true)) return;
    if (find.open && press.key === "Escape") {
      press.preventDefault();
      press.stopPropagation();
      find.close();
      return;
    }
    if (!asksFind(press, onMac())) return;
    press.preventDefault();
    press.stopPropagation();
    find.ask();
  });
  useEffect(() => {
    const listen = (press: KeyboardEvent): void => keys(press);
    window.addEventListener("keydown", listen, true);
    return () => window.removeEventListener("keydown", listen, true);
  }, []);
}

function OpenViewer({ shape, name, onFailed }: OpenProps) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const layout = useLayout(shape, view);
  const find = usePdfFind(shape.pdf, layout.showPage, view);
  useKeys(root, find);
  return (
    <div ref={root} data-pdf="" data-state="open" className="flex min-h-0 flex-col gap-2">
      <Toolbar layout={layout} />
      <div className="relative flex min-h-0 flex-col">
        {find.open ? <PdfFind find={find} /> : null}
        <div
          ref={view}
          role="region"
          aria-label={t("pdf.region", { name })}
          // The region scrolls with the arrow keys and Space, as T3 Code's does.
          tabIndex={0}
          onScroll={(event) => layout.scrolled(event.currentTarget)}
          className={`h-screen min-h-0 overflow-auto rounded-card bg-sunken ${FOCUS}`}
        >
          <Pages shape={shape} layout={layout} query={find.query} onFailed={onFailed} />
        </div>
      </div>
    </div>
  );
}
