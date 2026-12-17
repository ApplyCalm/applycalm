import {
  DOCUMENT_TEXT_MAX,
  PICTURE_BYTES_MAX,
  PICTURE_NAME_MAX,
  PICTURES_BYTES_MAX,
  PICTURES_MAX,
} from "@applycalm/core/picture-kind";
import type { TFunction } from "i18next";
import { Menu } from "@base-ui/react/menu";
import { CircleAlert, FileText, Folder, ImageIcon, Paperclip, X } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, CutText, FOCUS, Icon, IconButton } from "@applycalm/ui";
import { cancelWaiting, type Preparing } from "./box-draft.ts";
import { COMPOSER_FIELD } from "./composer-send.ts";
import type { Language } from "../../shared/settings.ts";
import { count, megabytes } from "../format.ts";
import { useLanguage } from "../i18n.ts";
import type { DraftPicture } from "./picture-draft.ts";
import { SOURCE_BYTES } from "./photo.ts";
import { PHOTO_PIXELS } from "./photo-size.ts";
import type { Refused } from "./use-picture-draft.ts";

const KINDS =
  "image/gif,image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,.pdf,.docx";

interface Chooser {
  /** While the application takes no files yet, a press says so and opens no chooser. */
  readonly early: boolean;
  readonly onEarly: () => void;
}

interface AttachProps extends Chooser {
  readonly onFiles: (files: readonly File[]) => void;
  readonly onFolder: (files: readonly File[]) => void;
}

const ITEM =
  "flex h-9 cursor-pointer items-center gap-2 rounded-control px-2 text-body outline-none data-highlighted:bg-accent-soft data-highlighted:text-accent-ink";

export function AttachButton({ early, onEarly, onFiles, onFolder }: AttachProps) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const trigger = <IconButton icon={Paperclip} name={t("composer.attach")} />;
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
      <input
        ref={folder}
        type="file"
        hidden
        webkitdirectory=""
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (early) onEarly();
          else onFolder(files);
        }}
      />
      {early ? (
        <IconButton icon={Paperclip} name={t("composer.attach")} onClick={onEarly} />
      ) : (
        <Menu.Root>
          <Menu.Trigger render={trigger} />
          <Menu.Portal>
            <Menu.Positioner side="top" align="start" sideOffset={4} className="z-40">
              <Menu.Popup className="w-44 rounded-card border border-line bg-raised p-1 text-ink shadow-menu outline-none">
                <Menu.Item className={ITEM} onClick={() => input.current?.click()}>
                  <Icon icon={FileText} />
                  {t("composer.files")}
                </Menu.Item>
                <Menu.Item className={ITEM} onClick={() => folder.current?.click()}>
                  <Icon icon={Folder} />
                  {t("composer.folder")}
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      )}
    </>
  );
}

interface InterruptedProps extends Chooser {
  readonly name: string;
  readonly replace: (file: File) => Promise<void>;
  readonly remove: () => void;
}

export function InterruptedFile({ name, replace, remove, early, onEarly }: InterruptedProps) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  return (
    <li className="flex min-w-0 shrink-0 items-center gap-2 text-small">
      <Icon icon={CircleAlert} className="text-danger" />
      <CutText className="min-w-0 flex-1" text={name} title={name} />
      <input
        ref={input}
        type="file"
        hidden
        accept={KINDS}
        data-part="reattach-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) {
            document.getElementById(COMPOSER_FIELD)?.focus();
            void replace(file);
          }
        }}
      />
      <Button
        size="small"
        kind="plain"
        aria-label={t("composer.reattachNamed", { name })}
        onClick={() => (early ? onEarly() : input.current?.click())}
      >
        {t("composer.reattach")}
      </Button>
      <IconButton icon={X} name={t("composer.removePicture", { name })} onClick={remove} />
    </li>
  );
}

interface StripProps {
  readonly pictures: readonly (DraftPicture | Preparing)[];
  readonly onRemove: (key: string) => void;
}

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
      className="flex size-full flex-col justify-end px-1 pb-1 text-meta leading-4"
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
export function PictureStrip({ pictures, onRemove }: StripProps) {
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
      {pictures.length > 0 ? (
        <ul
          aria-label={t("composer.pictures")}
          className="flex snap-x snap-proximity gap-2 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:thin]"
        >
          {pictures.map((picture) => (
            <li
              key={picture.key}
              className="relative size-16 shrink-0 snap-start overflow-hidden rounded-control border border-line bg-surface"
            >
              {"address" in picture ? (
                <img src={picture.address} alt={picture.name} className="size-full object-cover" />
              ) : (
                <PreparingPhoto name={picture.name} />
              )}
              <IconButton
                icon={X}
                name={t("composer.removePicture", { name: picture.name })}
                size="small"
                shape="round"
                onClick={() => onRemove(picture.key)}
                className="absolute end-1 top-1 border border-line bg-raised"
              />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** Why a file was not attached. Each reason's words by its whole key (rule 23). */
function refusedWords(t: TFunction, language: Language, refused: Refused): string {
  const name = "picture" in refused ? refused.picture : undefined;
  const size = megabytes(PICTURE_BYTES_MAX / 1024 / 1024, language);
  const words: Record<Refused["reason"], string> = {
    kind: name === undefined ? t("composer.refused.kindOf") : t("composer.refused.kind", { name }),
    conversion: t("composer.refused.conversion", { name }),
    pixels: t("composer.refused.pixels", { name, max: count(PHOTO_PIXELS / 1_000_000, language) }),
    size:
      name === undefined
        ? t("composer.refused.sizeOf", { size })
        : t("composer.refused.size", {
            name,
            size,
            source: megabytes(SOURCE_BYTES / 1024 / 1024, language),
          }),
    name: t("composer.refused.name", { max: count(PICTURE_NAME_MAX, language) }),
    count: t("composer.refused.count", { max: count(PICTURES_MAX, language) }),
    total: t("composer.refused.total", {
      size: megabytes(PICTURES_BYTES_MAX / 1024 / 1024, language),
    }),
    early: t("composer.refused.early"),
    noText: t("composer.refused.noText", { name }),
    unreadable: t("composer.refused.unreadable", { name }),
    expanded: t("composer.refused.expanded", { name, size }),
    longText: t("composer.refused.longText", { name, max: count(DOCUMENT_TEXT_MAX, language) }),
    textTotal: t("composer.refused.textTotal", { max: count(DOCUMENT_TEXT_MAX, language) }),
    notReady: t("composer.refused.notReady"),
  };
  if ("readFailed" in refused)
    return t("composer.refused.header", { limit: words[refused.reason] });
  return words[refused.reason];
}

export function CancelWaiting({ draftKey }: { readonly draftKey: string }) {
  const { t } = useTranslation();
  return (
    <Button
      size="small"
      className="self-start"
      data-part="cancel-waiting"
      onClick={() => {
        cancelWaiting(draftKey);
        document.getElementById(COMPOSER_FIELD)?.focus();
      }}
    >
      {t("composer.cancelWaiting")}
    </Button>
  );
}

export function DraftFilesNote({ attached }: { readonly attached: boolean }) {
  const { t } = useTranslation();
  return (
    <div role="status" className={attached ? undefined : "sr-only"}>
      {attached ? (
        <p id="draft-files-note" className="flex items-center gap-2 text-small text-ink-muted">
          <Icon icon={CircleAlert} className="text-attention" />
          {t("composer.draftFiles")}
        </p>
      ) : null}
    </div>
  );
}

export function RefusedNote({ refused }: { readonly refused: Refused | undefined }) {
  const { t } = useTranslation();
  const language = useLanguage();
  // The region is there before its words, so a screen reader says them when they come.
  return (
    <p
      role="alert"
      data-part="attach-refused"
      className={
        refused === undefined
          ? "sr-only"
          : `max-h-[2lh] overflow-y-auto overscroll-contain text-small leading-5 wrap-anywhere text-danger ${FOCUS}`
      }
    >
      {refused === undefined ? null : refusedWords(t, language, refused)}
    </p>
  );
}
