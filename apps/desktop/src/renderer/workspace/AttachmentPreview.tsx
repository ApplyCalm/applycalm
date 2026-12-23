import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ContentText, CutText, Dialog, FOCUS, IconButton } from "@applycalm/ui";
import { CvPdfDialog } from "../cvs/CvPdfDialog.tsx";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import {
  arrowTurn,
  isDocument,
  isLockedPreview,
  isSentPictures,
  isText,
  type Preview,
  turnedTo,
} from "./attachment-preview.ts";
import type { SentPicture, SentPictures } from "./attachment-preview.ts";
import { UnlockDialog } from "./LockedPdf.tsx";
import type { DraftDocument, DraftPicture, DraftText } from "./picture-draft.ts";
import { useFeedPicture } from "./use-feed-picture.ts";

function LargePicture({ address, name }: { readonly address: string; readonly name: string }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  if (failed) return <p role="alert">{t("feed.pictureUnread")}</p>;
  return (
    <img
      src={address}
      alt={name}
      className="min-h-0 w-full object-contain"
      onError={() => setFailed(true)}
    />
  );
}

/** A picture of a message, whose bytes the main process gives again for the preview. */
function LargeSentPicture({ picture }: { readonly picture: SentPicture }) {
  const { t } = useTranslation();
  const shows = useFeedPicture(picture.id);
  if (shows === undefined) return null;
  if (shows === "gone") return <p role="alert">{t("feed.pictureGone")}</p>;
  if (shows === "unread") return <p role="alert">{t("feed.pictureUnread")}</p>;
  return <LargePicture address={shows.address} name={picture.name} />;
}

function Turns({ onTurn }: { readonly onTurn: (by: 1 | -1) => void }) {
  const { t } = useTranslation();
  const keys = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const by = arrowTurn(event.key, document.documentElement.matches(":dir(rtl)"));
    if (by === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    onTurn(by);
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keys(event);
    // The dialog keeps the arrow keys from going further up, so the window hears them first.
    window.addEventListener("keydown", listen, true);
    return () => window.removeEventListener("keydown", listen, true);
  }, []);
  return (
    <span className="me-auto flex items-center gap-1">
      <IconButton
        icon={ChevronLeft}
        pointing
        name={t("composer.previousPicture")}
        onClick={() => onTurn(-1)}
      />
      <IconButton
        icon={ChevronRight}
        pointing
        name={t("composer.nextPicture")}
        onClick={() => onTurn(1)}
      />
    </span>
  );
}

/** The pictures the dialog goes through, and the one it opens on. */
function pagesOf(preview: DraftPicture | SentPictures | undefined) {
  if (preview === undefined) return { pages: [], at: 0 };
  return isSentPictures(preview)
    ? { pages: preview.sent, at: preview.at }
    : { pages: [preview], at: 0 };
}

interface PicturesProps {
  readonly preview: DraftPicture | SentPictures | undefined;
  readonly onClose: (event: Event) => void;
}

function PicturePreview({ preview, onClose }: PicturesProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { pages, at } = pagesOf(preview);
  const [turned, setTurned] = useState<{ readonly of: typeof preview; readonly at: number }>();
  const index = turned !== undefined && turned.of === preview ? turned.at : at;
  const picture = pages[index];
  const several = pages.length > 1;
  const turn = (by: 1 | -1) => setTurned({ of: preview, at: turnedTo(index, by, pages.length) });
  const fileName = picture ? (
    <span aria-live="polite" aria-atomic="true" className="flex min-w-0 items-baseline gap-2">
      <CutText text={picture.name} className="block min-w-0" />
      {several ? (
        <span className="shrink-0 tabular-nums">
          {t("composer.pictureAt", {
            at: count(index + 1, locale),
            of: count(pages.length, locale),
          })}
        </span>
      ) : null}
    </span>
  ) : null;
  return (
    <Dialog
      open={picture !== undefined}
      onClose={onClose}
      title={t("composer.previewTitle")}
      description={fileName}
      footer={
        <>
          {several ? <Turns onTurn={turn} /> : null}
          <Button onClick={(event) => onClose(event.nativeEvent)}>
            {t("composer.closePreview")}
          </Button>
        </>
      }
    >
      {/* With several, one height for all keeps the buttons under the pointer from one to the next. */}
      <div className={`flex min-h-0 flex-col justify-center ${several ? "h-screen" : ""}`}>
        {picture === undefined ? null : "address" in picture ? (
          <LargePicture key={picture.key} address={picture.address} name={picture.name} />
        ) : (
          <LargeSentPicture key={picture.id} picture={picture} />
        )}
      </div>
    </Dialog>
  );
}

function PdfPreview({
  file,
  onClose,
}: {
  readonly file: DraftDocument | undefined;
  readonly onClose: (event: Event) => void;
}) {
  const { t } = useTranslation();
  const bytes = file?.bytes;
  const read = useCallback(() => {
    if (bytes === undefined) return Promise.reject(new Error("No PDF is open."));
    return Promise.resolve(bytes);
  }, [bytes]);
  return (
    <CvPdfDialog
      open={file !== undefined}
      onClose={onClose}
      name={file?.name ?? ""}
      about={t("composer.pdfAbout")}
      read={read}
    />
  );
}

function TextPreview({
  file,
  onClose,
}: {
  readonly file: DraftText | undefined;
  readonly onClose: (event: Event) => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={file !== undefined}
      onClose={onClose}
      title={file?.name ?? ""}
      description={t("composer.textAbout")}
      footer={<Button onClick={(event) => onClose(event.nativeEvent)}>{t("pdf.close")}</Button>}
    >
      <div
        role="region"
        aria-label={file?.name}
        tabIndex={0}
        // The dialog cuts at its body's edge, so the focus line lies inside.
        className={`focus-visible:-outline-offset-2! max-h-96 overflow-y-auto overscroll-contain rounded-control border border-line bg-sunken px-3 py-2 ${FOCUS}`}
      >
        <ContentText
          data-part="draft-text"
          className="text-small whitespace-pre-wrap wrap-anywhere select-text [unicode-bidi:plaintext]"
        >
          {file?.text}
        </ContentText>
      </div>
    </Dialog>
  );
}

/** The preview of one attachment over the Workspace: pictures one at a time, a PDF's pages, a text or a locked PDF's password. */
export function AttachmentPreview({
  preview,
  onClose,
}: {
  readonly preview: Preview | undefined;
  readonly onClose: (event: Event) => void;
}) {
  const file = preview !== undefined && isDocument(preview) ? preview : undefined;
  const text = preview !== undefined && isText(preview) ? preview : undefined;
  const locked = preview !== undefined && isLockedPreview(preview) ? preview : undefined;
  const pictures =
    preview === undefined || isDocument(preview) || isText(preview) || isLockedPreview(preview)
      ? undefined
      : preview;
  return (
    <>
      <PicturePreview preview={pictures} onClose={onClose} />
      <PdfPreview file={file} onClose={onClose} />
      <TextPreview file={text} onClose={onClose} />
      <UnlockDialog locked={locked} onClose={onClose} />
    </>
  );
}
