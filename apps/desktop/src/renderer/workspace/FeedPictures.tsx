import { ImageOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon } from "@applycalm/ui";
import type { SentPicture } from "./attachment-preview.ts";
import { useRunActions } from "./run-actions.ts";
import { useFeedPicture } from "./use-feed-picture.ts";

interface TileProps {
  readonly picture: SentPicture;
  readonly alone: boolean;
  /** Opens the preview of the message's pictures on this one. */
  readonly onOpen: () => void;
}

function Tile({ picture, alone, onOpen }: TileProps) {
  const { t } = useTranslation();
  const shows = useFeedPicture(picture.id);
  if (shows === undefined) return null;
  if (shows === "gone" || shows === "unread")
    return (
      <span className="flex size-full flex-col items-center justify-center gap-1 px-2 text-center text-meta text-ink-muted">
        <Icon icon={ImageOff} />
        <bdi className="max-w-full truncate">{picture.name}</bdi>
        <span className="sr-only">
          {shows === "gone" ? t("feed.pictureGone") : t("feed.pictureUnread")}
        </span>
      </span>
    );
  // A picture alone keeps its own shape, since a crop hides most of a wide screenshot.
  const fit = alone ? "h-full w-auto max-w-full object-contain" : "size-full object-cover";
  return (
    <button
      type="button"
      aria-label={t("composer.previewPicture", { name: picture.name })}
      onClick={(event) => {
        if (event.detail <= 1) onOpen();
      }}
      // The tiles are cut at their card's corners, so the focus line lies inside.
      className={`block h-full focus-visible:-outline-offset-2! ${alone ? "max-w-full rounded-[inherit]" : "w-full"} ${FOCUS}`}
    >
      <img src={shows.address} alt={picture.name} decoding="async" className={`block ${fit}`} />
    </button>
  );
}

// T3 Code's collage: two pictures side by side, three with the first one tall, and more in rows of
// two with an odd last one across both.
function gridOf(count: number): string {
  if (count === 2) return "auto-rows-[12rem] grid-cols-2";
  if (count === 3) return "auto-rows-[6rem] grid-cols-[3fr_2fr]";
  return "auto-rows-[6rem] grid-cols-2";
}

function spanOf(count: number, index: number): string {
  if (count === 3 && index === 0) return "row-span-2";
  if (count > 3 && count % 2 === 1 && index === count - 1) return "col-span-2";
  return "";
}

interface FeedPicturesProps {
  readonly pictures: readonly SentPicture[];
  readonly inCard?: boolean;
}

/**
 * The pictures of a message, over its words as T3 Code's `TimelineUserMessageRow` draws them. Each
 * part has its height before its picture comes, so the feed under it does not move. In a card they
 * take the smaller corner of a part of it.
 */
export function FeedPictures({ pictures, inCard = false }: FeedPicturesProps) {
  const { t } = useTranslation();
  const openPictures = useRunActions()?.openPictures;
  const [first] = pictures;
  if (first === undefined) return null;
  const corner = inCard ? "rounded-chip" : "rounded-card";
  if (pictures.length === 1)
    return (
      <div
        data-part="pictures"
        className={`flex h-48 max-w-full min-w-24 justify-end overflow-hidden border border-line bg-surface ${corner}`}
      >
        <Tile picture={first} alone onOpen={() => openPictures?.(pictures, 0)} />
      </div>
    );
  return (
    <ul
      data-part="pictures"
      aria-label={t("feed.pictures")}
      className={`grid w-80 max-w-full gap-0.5 overflow-hidden border border-line bg-line ${corner} ${gridOf(pictures.length)}`}
    >
      {pictures.map((picture, index) => (
        <li
          key={picture.id}
          className={`overflow-hidden bg-surface ${spanOf(pictures.length, index)}`}
        >
          <Tile picture={picture} alone={false} onOpen={() => openPictures?.(pictures, index)} />
        </li>
      ))}
    </ul>
  );
}
