import { ChevronDown, X } from "lucide-react";
import {
  type KeyboardEvent,
  type RefObject,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { textItemsOf } from "@applycalm/resume-engine/pdf-lines";
import type { PDFDocumentProxy } from "@applycalm/resume-engine/pdf-view";
import { FOCUS, IconButton } from "@applycalm/ui";
import { year } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { pagesWith } from "./pdf-find.ts";

// The longest phrase the field takes, as the thread's find.
const LONGEST = 200;
// The pages are read once the person stops typing this long, as in T3 Code.
const SETTLE_MS = 250;

/** The pages that hold the words asked, or that they could not be read. */
type Found =
  | { readonly query: string; readonly pages: readonly number[] }
  | { readonly query: string; readonly failed: true };

/**
 * Reads each page's text for `query` once the typing settles, and gives the pages that hold it, by
 * the same reading that marks the words. A new search forgets the last, so a failure is not shown again.
 */
function useFoundPages(pdf: PDFDocumentProxy, query: string) {
  const [found, setFound] = useState<Found | undefined>(undefined);
  useEffect(() => {
    if (query.trim() === "") return undefined;
    let live = true;
    const search = async (): Promise<void> => {
      const textOf = async (page: number) => {
        const { items } = await (await pdf.getPage(page + 1)).getTextContent();
        return textItemsOf(items);
      };
      const pages = await pagesWith(query, { pages: pdf.numPages, textOf, live: () => live });
      if (pages !== undefined) setFound({ query, pages });
    };
    const timer = setTimeout(() => {
      search().catch((error: unknown) => {
        if (!live) return;
        console.error(error);
        setFound({ query, failed: true });
      });
    }, SETTLE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [pdf, query]);
  return {
    found: found?.query === query ? found : undefined,
    forget: (): void => setFound(undefined),
  };
}

/**
 * Find in PDF, as T3 Code's viewer has it: the shortcut opens the field or selects its words, the
 * view moves to the first page that holds them, and Next matching page goes round the rest.
 */
export function usePdfFind(
  pdf: PDFDocumentProxy,
  showPage: (index: number) => void,
  view: RefObject<HTMLElement | null>,
) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const { found, forget } = useFoundPages(pdf, query);
  const pages = found !== undefined && "pages" in found ? found.pages : [];
  const first = pages[0];
  // Only a new first match moves the view, and not each draw of the pages.
  const jump = useEffectEvent((page: number) => showPage(page));
  useLayoutEffect(() => {
    if (first !== undefined) jump(first);
  }, [first]);
  useLayoutEffect(() => {
    if (open) field.current?.focus({ preventScroll: true });
  }, [open]);
  return {
    open,
    query,
    field,
    pages,
    at: Math.min(at, Math.max(0, pages.length - 1)),
    searching: query.trim() !== "" && found === undefined,
    failed: found !== undefined && "failed" in found,
    search: (next: string): void => {
      forget();
      setQuery(next);
      setAt(0);
    },
    next: (): void => {
      if (pages.length === 0) return;
      const step = (at + 1) % pages.length;
      setAt(step);
      showPage(pages[step] ?? 0);
    },
    ask: (): void => {
      if (open) {
        field.current?.focus({ preventScroll: true });
        field.current?.select();
      } else setOpen(true);
    },
    close: (): void => {
      view.current?.focus({ preventScroll: true });
      forget();
      setOpen(false);
      setQuery("");
      setAt(0);
    },
  };
}

type Find = ReturnType<typeof usePdfFind>;

/** What the end of the field shows: the matching page in hand of how many, or that it searches. */
function Count({ find }: { readonly find: Find }) {
  const { t } = useTranslation();
  const locale = useLocale();
  if (find.query.trim() === "" || find.failed) return null;
  const at = find.pages.length === 0 ? 0 : find.at + 1;
  return (
    <bdi
      role="status"
      data-part="pdf-find-count"
      className="text-small text-ink-muted tabular-nums"
    >
      {find.searching
        ? t("pdf.searching")
        : t("find.count", { at: year(at, locale), of: year(find.pages.length, locale) })}
    </bdi>
  );
}

/** T3 Code's find field over the pages: the words, the count, Next matching page and Close find. */
export function PdfFind({ find }: { readonly find: Find }) {
  const { t } = useTranslation();
  // Enter goes to the next matching page. An input method keeps its own.
  const step = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    event.stopPropagation();
    find.next();
  };
  return (
    <div role="search" aria-label={t("pdf.find")} className="absolute end-3 top-2 z-10 w-72">
      <div className="relative flex items-center">
        <input
          ref={find.field}
          type="text"
          role="searchbox"
          aria-label={t("pdf.find")}
          placeholder={t("pdf.find")}
          maxLength={LONGEST}
          spellCheck={false}
          autoComplete="off"
          value={find.query}
          onChange={(event) => find.search(event.currentTarget.value)}
          onKeyDown={step}
          className={`h-10 w-full rounded-control border border-line-strong bg-raised ps-3 pe-36 text-body shadow-menu [unicode-bidi:plaintext] placeholder:text-ink-muted ${FOCUS}`}
        />
        <div className="absolute end-1 flex items-center gap-1">
          <Count find={find} />
          {find.query.trim() === "" ? null : (
            <IconButton
              icon={ChevronDown}
              name={t("pdf.nextMatch")}
              disabled={find.pages.length === 0}
              onClick={find.next}
            />
          )}
          <IconButton icon={X} name={t("find.close")} onClick={find.close} />
        </div>
      </div>
      {find.failed ? (
        <p role="status" className="mt-1 rounded-control bg-raised p-2 text-small text-danger">
          {t("pdf.findFailed")}
        </p>
      ) : null}
    </div>
  );
}
