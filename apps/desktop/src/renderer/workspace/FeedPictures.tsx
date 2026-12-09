import { ImageOff } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "@applycalm/ui";
import { useRunActions } from "./run-actions.ts";

interface Picture {
  readonly id: number;
  readonly name: string;
}

/** The picture's address once the main process gave it: null when its file is gone. */
function useAddress(id: number): string | null | undefined {
  const ask = useRunActions()?.picture;
  const [address, setAddress] = useState<string | null>();
  useEffect(() => {
    if (ask === undefined) return undefined;
    let shown = true;
    const read = async () => {
      const given = await ask(id);
      if (shown) setAddress(given);
    };
    void read();
    return () => {
      shown = false;
    };
  }, [ask, id]);
  return address;
}

function Tile({ picture, alone }: { readonly picture: Picture; readonly alone: boolean }) {
  const { t } = useTranslation();
  const address = useAddress(picture.id);
  if (address === null)
    return (
      <span className="flex size-full flex-col items-center justify-center gap-1 px-2 text-center text-meta text-ink-muted">
        <Icon icon={ImageOff} />
        <bdi className="max-w-full truncate">{picture.name}</bdi>
        <span className="sr-only">{t("feed.pictureGone")}</span>
      </span>
    );
  if (address === undefined) return null;
  // A picture alone keeps its own shape, since a crop hides most of a wide screenshot.
  const fit = alone ? "h-full w-auto max-w-full object-contain" : "size-full object-cover";
  return <img src={address} alt={picture.name} decoding="async" className={`block ${fit}`} />;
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

/**
 * The pictures of a message, over its words as T3 Code's `TimelineUserMessageRow` draws them. Each
 * part has its height before its picture comes, so the feed under it does not move.
 */
export function FeedPictures({ pictures }: { readonly pictures: readonly Picture[] }) {
  const { t } = useTranslation();
  const [first] = pictures;
  if (first === undefined) return null;
  if (pictures.length === 1)
    return (
      <div
        data-part="pictures"
        className="flex h-48 max-w-full min-w-24 justify-end overflow-hidden rounded-card border border-line bg-surface"
      >
        <Tile picture={first} alone />
      </div>
    );
  return (
    <ul
      data-part="pictures"
      aria-label={t("feed.pictures")}
      className={`grid w-80 max-w-full gap-0.5 overflow-hidden rounded-card border border-line bg-line ${gridOf(pictures.length)}`}
    >
      {pictures.map((picture, index) => (
        <li
          key={picture.id}
          className={`overflow-hidden bg-surface ${spanOf(pictures.length, index)}`}
        >
          <Tile picture={picture} alone={false} />
        </li>
      ))}
    </ul>
  );
}
