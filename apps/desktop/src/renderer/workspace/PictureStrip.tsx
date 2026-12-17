import { ImageIcon, X } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CutText, Dialog, FOCUS, Icon, IconButton } from "@applycalm/ui";
import { count } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { Preparing } from "./box-draft.ts";
import type { DraftPicture } from "./picture-draft.ts";
function reveal(element: HTMLSpanElement | null) {
  if (element?.closest("ul")?.contains(document.activeElement)) return;
  element?.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function PreparingPhoto({ name }: { readonly name: string }) {
  const { t } = useTranslation();
  return (
    <span
      aria-hidden="true"
      data-part="preparing-photo"
      ref={reveal}
      className="flex size-full flex-col justify-end overflow-hidden rounded-control border border-line bg-surface px-1 pb-1 text-meta leading-4"
    >
      <Icon icon={ImageIcon} className="mb-1 text-ink-muted" />
      <bdi className="truncate leading-4! [text-align:-webkit-match-parent]" title={name}>
        {name}
      </bdi>
      <span className="leading-4! whitespace-nowrap text-ink-muted">{t("composer.preparing")}</span>
    </span>
  );
}

/** The pictures attached to the message, in the tiles of T3 Code's `ComposerAttachmentStrip`. */
export function PictureStrip(props: StripProps) {
  const { pictures } = props;
  const { t } = useTranslation();
  const active = pictures.find((picture) => "stop" in picture);
  return (
    <>
      <span role="status" data-part="photo-status" className="sr-only">
        {active ? (
          <>
            {t("composer.preparing")} <bdi>{active.name}</bdi>
          </>
        ) : null}
      </span>
      {pictures.length ? <Tiles {...props} /> : null}
    </>
  );
}
interface StripProps {
  readonly pictures: readonly (DraftPicture | Preparing)[];
  readonly onRemove: (key: string) => void;
  readonly onPreview: ((picture: DraftPicture) => void) | undefined;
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
          if (event.detail <= 1) onPreview?.(picture);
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

function Tile({
  picture,
  onRemove,
  onPreview: preview,
}: Pick<StripProps, "onRemove" | "onPreview"> & { readonly picture: DraftPicture | Preparing }) {
  const { t } = useTranslation();
  return "address" in picture ? (
    <Thumbnail picture={picture} onRemove={onRemove} onPreview={preview} />
  ) : (
    <>
      <PreparingPhoto name={picture.name} />
      <IconButton
        icon={X}
        name={t("composer.removePicture", { name: picture.name })}
        size="small"
        shape="round"
        onClick={() => onRemove(picture.key)}
        className="absolute end-1 top-1 border border-line bg-raised"
      />
    </>
  );
}

/** Even with every picture in reach, one row leaves room for the feed's next action. */
function Tiles({ pictures, onRemove, onPreview }: StripProps) {
  const { t } = useTranslation();
  const { row, capacity } = useRow();
  const [expanded, expand] = useState(false);
  const [opener, setOpener] = useState<string>();
  const firstHidden = useRef<number | null>(null);
  // A resize during the preview must leave its button in reach when the dialog returns focus.
  const overflow = capacity > 0 && pictures.length > capacity;
  const hidesOpener =
    overflow && pictures.findIndex((picture) => picture.key === opener) >= capacity - 1;
  const folded = overflow && !pictures.some((item) => "stop" in item) && !expanded && !hidesOpener;
  const preview = (picture: DraftPicture) => {
    setOpener(picture.key);
    onPreview?.(picture);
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
            <Tile picture={picture} onRemove={onRemove} onPreview={preview} />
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
