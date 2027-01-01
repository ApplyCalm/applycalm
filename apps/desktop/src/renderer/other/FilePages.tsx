// The pages of the file an employer would get, as the other computer draws them. They are held for
// as long as the dialog is open, as on a phone.
import { CV_PAGES_MAX, type PagePicture } from "@applycalm/core/phone-link/job";
import { CvPages, type NoPages } from "@applycalm/core/phone-side/cv-pages";
import { sendsSame } from "@applycalm/core/phone-side/cv-review";
import { Button, Dialog } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { Eye, LoaderCircle, RotateCcw } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { askOther, useOtherComputer } from "./other-now.ts";
import { pageWords } from "./other-words.ts";
import { Banner, ConnectionSaid } from "./Reached.tsx";

const EVERY = Array.from({ length: CV_PAGES_MAX }, (_, at) => at + 1);

interface PagesProps {
  /** What Approve CV sends as its card stands now. */
  readonly of: Parameters<typeof sendsSame>[0];
  /** A form that takes Word files gets a Word file of it in place of these pages. */
  readonly word: boolean;
  /** What the other computer is called inside a sentence. */
  readonly computer: string;
  /** It is away, so no page comes now. */
  readonly off: boolean;
}

/** The pages as the card stood when the dialog opened. */
function usePages({ of, off }: PagesProps) {
  const [pages] = useState(() => new CvPages(askOther, of));
  const shown = useSyncExternalStore(pages.listen, pages.shown);
  const { count: known = 1 } = shown;
  useEffect(() => {
    pages.watched(true);
    return () => pages.watched(false);
  }, [pages]);
  // A file that got shorter starts again at its first page, and its others are asked for after it.
  useEffect(() => pages.want(EVERY.slice(0, known)), [pages, known]);
  // What the connection took with it is asked for again.
  useEffect(() => {
    if (!off) pages.resume();
  }, [pages, off]);
  return { pages, shown };
}

function noneWords(t: TFunction, none: NoPages, computer: string): string {
  return none === "noPicture"
    ? t("other.pages.none", { computer })
    : t("other.pages.over", { computer });
}

interface SheetProps {
  readonly at: number;
  readonly total: number;
  readonly picture: PagePicture;
}

function Sheet({ at, total, picture }: SheetProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { width, height, jpeg } = picture;
  const place = { at: count(at, locale), of: count(total, locale) };
  return (
    <img
      src={`data:image/jpeg;base64,${jpeg}`}
      width={width}
      height={height}
      alt={pageWords(t, picture, place)}
      className="h-auto w-full rounded-control border border-line"
    />
  );
}

function Pages(props: PagesProps) {
  const { computer, off, word } = props;
  const { t } = useTranslation();
  const locale = useLocale();
  const view = useOtherComputer();
  const { pages, shown } = usePages(props);
  const { count: known, pictures, failed, none, more } = shown;
  if (none !== undefined)
    return <p className="text-body text-pretty">{noneWords(t, none, computer)}</p>;
  const total = known ?? 1;
  return (
    <>
      {word ? (
        <p className="text-small text-pretty text-ink-muted">{t("other.pages.word")}</p>
      ) : null}
      <div role="status" className="empty:hidden">
        {view.state === "paired" ? <ConnectionSaid view={view} over /> : null}
      </div>
      {EVERY.slice(0, total).map((at) => {
        const picture = pictures.get(at);
        if (picture !== undefined) return <Sheet key={at} {...{ at, total, picture }} />;
        // The line over the pages says why the others are not here. They come with the connection.
        if (off) return null;
        const number = count(at, locale);
        return failed.has(at) ? (
          <div key={at} className="flex flex-wrap items-center gap-3">
            <p role="alert" className="text-body">
              {t("other.pages.failed", { number })}
            </p>
            <Button size="small" icon={RotateCcw} onClick={() => pages.again(at)}>
              {t("run.tryAgain")}
            </Button>
          </div>
        ) : (
          <Banner
            key={at}
            icon={LoaderCircle}
            tone="animate-spin text-link motion-reduce:animate-none"
            words={t("other.pages.loading", { number })}
          />
        );
      })}
      {more ? (
        <p className="text-small text-pretty text-ink-muted">
          {t("other.pages.more", { computer })}
        </p>
      ) : null}
    </>
  );
}

/** The pages for as long as Approve CV sends what it did when they were opened. */
function SentPages(props: PagesProps) {
  const { t } = useTranslation();
  const [opened] = useState(props.of);
  if (sendsSame(opened, props.of)) return <Pages {...props} />;
  return <p className="text-body text-pretty">{noneWords(t, "changed", props.computer)}</p>;
}

/** The button that opens the pages. */
export function FilePages(props: PagesProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button icon={Eye} className="self-start" disabled={props.off} onClick={() => setOpen(true)}>
        {t("other.pages.see")}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={t("cv.file")}
        footer={<Button onClick={close}>{t("pdf.close")}</Button>}
      >
        {open ? <SentPages {...props} /> : null}
      </Dialog>
    </>
  );
}
