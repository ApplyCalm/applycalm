// The pages of the file an employer would get, as the other computer draws them. They are held for
// as long as the dialog is open, as on a phone.
import { CV_PAGES_MAX, type PagePicture } from "@applycalm/core/phone-link/job";
import { CvPages, type NoPages } from "@applycalm/core/phone-side/cv-pages";
import { Button, Dialog } from "@applycalm/ui";
import type { TFunction } from "i18next";
import { Eye, LoaderCircle, RotateCcw } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { askOther, useOtherComputer } from "./other-now.ts";
import { Banner, ConnectionSaid } from "./Reached.tsx";

const EVERY = Array.from({ length: CV_PAGES_MAX }, (_, at) => at + 1);

interface PagesProps {
  readonly of: ConstructorParameters<typeof CvPages>[1];
  /** What the other computer is called inside a sentence. */
  readonly computer: string;
  /** It is away, so no page comes now. */
  readonly off: boolean;
}

function usePages({ of, off }: PagesProps) {
  const [pages] = useState(() => new CvPages(askOther, of));
  const shown = useSyncExternalStore(pages.listen, pages.shown);
  useEffect(() => {
    pages.watched(true);
    pages.want(EVERY);
    return () => pages.watched(false);
  }, [pages]);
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

function Sheet({ at, total, picture: { width, height, jpeg, text } }: SheetProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const place = { at: count(at, locale), of: count(total, locale) };
  return (
    <img
      src={`data:image/jpeg;base64,${jpeg}`}
      width={width}
      height={height}
      alt={text === "" ? t("other.pages.silent", place) : text}
      className="h-auto w-full rounded-control border border-line"
    />
  );
}

function Pages(props: PagesProps) {
  const { computer, off } = props;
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
        {open ? <Pages {...props} /> : null}
      </Dialog>
    </>
  );
}
