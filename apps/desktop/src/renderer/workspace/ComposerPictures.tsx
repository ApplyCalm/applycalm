import {
  PICTURE_BYTES_MAX,
  PICTURE_NAME_MAX,
  PICTURES_BYTES_MAX,
  PICTURES_MAX,
} from "@applycalm/core/picture-kind";
import type { TFunction } from "i18next";
import { Paperclip, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CutText, Dialog, FOCUS, IconButton } from "@applycalm/ui";
import type { Language } from "../../shared/settings.ts";
import { count, megabytes } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { DraftPicture } from "./picture-draft.ts";
import type { Refused } from "./use-picture-draft.ts";

// The kinds the store keeps. A file of another kind picked anyway is refused by its bytes.
const KINDS = "image/gif,image/jpeg,image/png,image/webp";

interface AttachProps {
  /** While the application takes no picture yet, a press says so and opens no chooser. */
  readonly early: boolean;
  readonly onEarly: () => void;
  readonly onFiles: (files: readonly File[]) => void;
}

/** T3 Code's paperclip, at the start of the box's foot. It opens the chooser for pictures. */
export function AttachButton({ early, onEarly, onFiles }: AttachProps) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={KINDS}
        data-part="attach-input"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          // The same file picked again is a change again.
          event.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
      <IconButton
        icon={Paperclip}
        name={t("composer.attach")}
        // A press with the pointer leaves the focus in the field, as T3 Code's does.
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => (early ? onEarly() : input.current?.click())}
      />
    </>
  );
}

interface StripProps {
  readonly pictures: readonly DraftPicture[];
  readonly onRemove: (key: string) => void;
  readonly onPreview: (picture: DraftPicture) => void;
}

function useRow() {
  const row = useRef<HTMLUListElement>(null);
  const [capacity, setCapacity] = useState(0);
  useLayoutEffect(() => {
    const list = row.current;
    const room = list?.parentElement;
    if (!list || !room) return undefined;
    const measure = () => {
      const tile = list.firstElementChild;
      if (!tile) return;
      const gap = Number.parseFloat(getComputedStyle(list).columnGap);
      setCapacity(Math.floor((room.clientWidth + gap) / (tile.clientWidth + gap)));
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(room);
    return () => sizes.disconnect();
  }, []);
  return { row, capacity };
}

function Thumbnail({
  picture,
  onRemove,
  onPreview,
}: Pick<StripProps, "onRemove" | "onPreview"> & {
  readonly picture: DraftPicture;
}) {
  const { t } = useTranslation();
  const { key, name, address } = picture;
  return (
    <>
      <button
        type="button"
        aria-label={t("composer.previewPicture", { name })}
        onClick={(event) => {
          if (event.detail <= 1) onPreview(picture);
        }}
        className={`block size-full overflow-hidden rounded-control border border-line bg-surface focus-visible:-outline-offset-2! ${FOCUS}`}
      >
        <img src={address} alt={name} className="size-full object-cover" />
      </button>
      <IconButton
        icon={X}
        name={t("composer.removePicture", { name })}
        shape="round"
        onClick={(event) => {
          if (event.detail <= 1) onRemove(key);
        }}
        // The round control needs a full square to press over the preview underneath it.
        className="absolute end-1 top-1 size-6! border border-line bg-raised before:absolute before:-inset-px"
      />
    </>
  );
}

/** Even with every picture in reach, one row leaves room for the feed's next action. */
export function PictureStrip({ pictures, onRemove, onPreview }: StripProps) {
  const { t } = useTranslation();
  const { row, capacity } = useRow();
  const [expanded, expand] = useState(false);
  const [opener, setOpener] = useState<string>();
  const firstHidden = useRef<number | null>(null);
  // A resize during the preview must leave its button in reach when the dialog returns focus.
  const overflow = capacity > 0 && pictures.length > capacity;
  const hidesOpener =
    overflow && pictures.findIndex((picture) => picture.key === opener) >= capacity - 1;
  const folded = overflow && !expanded && !hidesOpener;
  const preview = (picture: DraftPicture) => {
    setOpener(picture.key);
    onPreview(picture);
  };
  const visible = folded ? Math.max(1, capacity - 1) : pictures.length;
  const remaining = count(pictures.length - visible, useLanguage());
  useLayoutEffect(() => {
    const index = firstHidden.current;
    if (!expanded || index === null) return;
    firstHidden.current = null;
    row.current?.children[index]?.querySelector("button")?.focus();
  }, [expanded, row]);
  return (
    <div className="flex items-start gap-2">
      <ul
        ref={row}
        onFocus={() => {
          if (hidesOpener) expand(true);
          setOpener(undefined);
        }}
        aria-label={t("composer.pictures")}
        className="flex min-w-0 snap-x snap-proximity gap-2 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:thin]"
      >
        {pictures.map((picture, index) => (
          <li
            key={picture.key}
            hidden={index >= visible}
            className="relative size-16 shrink-0 snap-start"
          >
            <Thumbnail picture={picture} onRemove={onRemove} onPreview={preview} />
          </li>
        ))}
      </ul>
      {folded ? (
        <Button
          aria-label={t("composer.morePictures", { remaining })}
          className="size-16! justify-center"
          onClick={() => {
            firstHidden.current = visible;
            expand(true);
          }}
        >
          <bdi dir="ltr">{t("composer.extraPictures", { remaining })}</bdi>
        </Button>
      ) : null}
    </div>
  );
}

function LargePicture({ picture }: { readonly picture: DraftPicture }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  if (failed) return <p role="alert">{t("feed.pictureUnread")}</p>;
  return (
    <img
      src={picture.address}
      alt={picture.name}
      className="min-h-0 w-full object-contain"
      onError={() => setFailed(true)}
    />
  );
}

export function PicturePreview({
  picture,
  onClose,
}: {
  readonly picture: DraftPicture | undefined;
  readonly onClose: (event: Event) => void;
}) {
  const { t } = useTranslation();
  const fileName = picture ? <CutText text={picture.name} className="block" /> : null;
  return (
    <Dialog
      open={picture !== undefined}
      onClose={onClose}
      title={t("composer.previewTitle")}
      description={fileName}
      footer={
        <Button onClick={(event) => onClose(event.nativeEvent)}>
          {t("composer.closePreview")}
        </Button>
      }
    >
      {picture ? <LargePicture key={picture.key} picture={picture} /> : null}
    </Dialog>
  );
}

/** Why a picture was not attached. Each reason's words by its whole key (rule 23). */
function refusedWords(t: TFunction, language: Language, refused: Refused): string {
  const name = "picture" in refused ? refused.picture : undefined;
  const size = megabytes(PICTURE_BYTES_MAX / 1024 / 1024, language);
  const words: Record<Refused["reason"], string> = {
    kind: name === undefined ? t("composer.refused.kindOf") : t("composer.refused.kind", { name }),
    size:
      name === undefined
        ? t("composer.refused.sizeOf", { size })
        : t("composer.refused.size", { name, size }),
    name: t("composer.refused.name", { max: count(PICTURE_NAME_MAX, language) }),
    count: t("composer.refused.count", { max: count(PICTURES_MAX, language) }),
    total: t("composer.refused.total", {
      size: megabytes(PICTURES_BYTES_MAX / 1024 / 1024, language),
    }),
    early: t("composer.refused.early"),
    notReady: t("composer.refused.notReady"),
  };
  return words[refused.reason];
}

export function RefusedNote({ refused }: { readonly refused: Refused | undefined }) {
  const { t } = useTranslation();
  const language = useLanguage();
  // The region is there before its words, so a screen reader says them when they come.
  return (
    <p
      role="alert"
      data-part="attach-refused"
      className={refused === undefined ? "sr-only" : "text-small text-danger"}
    >
      {refused === undefined ? null : refusedWords(t, language, refused)}
    </p>
  );
}
