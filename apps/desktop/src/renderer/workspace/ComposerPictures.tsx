import {
  DOCUMENT_TEXT_MAX,
  PICTURE_BYTES_MAX,
  PICTURE_NAME_MAX,
  PICTURES_BYTES_MAX,
  PICTURES_MAX,
} from "@applycalm/core/picture-kind";
import type { TFunction } from "i18next";
import { Menu } from "@base-ui/react/menu";
import { CircleAlert, FileText, Folder, Paperclip, X } from "lucide-react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, CutText, FOCUS, Icon, IconButton } from "@applycalm/ui";
import { cancelWaiting } from "./box-draft.ts";
import { draftField } from "./draft-field.ts";
import { count, isolated, type Locale, megabytes } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { chordLabel, onMac, PASTE_INLINE } from "../shortcuts.ts";
import { MESSAGE_MAX } from "../../shared/job.ts";
export { PictureStrip } from "./PictureStrip.tsx";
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
  /** Takes a folder too, by a menu. Without it, the paperclip opens the file chooser at once. */
  readonly onFolder?: (files: readonly File[]) => void;
}

const ITEM =
  "flex h-9 cursor-pointer items-center gap-2 rounded-control px-2 text-body outline-none data-highlighted:bg-accent-soft data-highlighted:text-accent-ink";

export function AttachButton({ early, onEarly, onFiles, onFolder }: AttachProps) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const name = onFolder ? t("composer.attach") : t("composer.attachFiles");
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
          else onFolder?.(files);
        }}
      />
      {early || !onFolder ? (
        <IconButton
          icon={Paperclip}
          name={name}
          onClick={early ? onEarly : () => input.current?.click()}
        />
      ) : (
        <Menu.Root>
          <Menu.Trigger render={<IconButton icon={Paperclip} name={name} />} />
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
  readonly draftKey: string;
  readonly replace: (file: File) => Promise<void>;
  readonly remove: () => void;
}

export function InterruptedFile(props: InterruptedProps) {
  const { name, draftKey, replace, remove, early, onEarly } = props;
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
            draftField(draftKey)?.focus();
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
      <IconButton
        icon={X}
        name={t("composer.removePicture", { name })}
        onClick={(event) => {
          if (event.detail <= 1) remove();
        }}
      />
    </li>
  );
}

/** Why a file was not attached. Each reason's words by its whole key (rule 23). */
function refusedWords(t: TFunction, locale: Locale, refused: Refused): string {
  if (refused.reason === "readFailed")
    return t("composer.refused.readFailed", { name: isolated(refused.picture) });
  const name = "picture" in refused ? refused.picture : undefined;
  const size = megabytes(PICTURE_BYTES_MAX / 1024 / 1024, locale);
  const words: Record<typeof refused.reason, string> = {
    kind: name === undefined ? t("composer.refused.kindOf") : t("composer.refused.kind", { name }),
    conversion: t("composer.refused.conversion", { name }),
    pixels: t("composer.refused.pixels", { name, max: count(PHOTO_PIXELS / 1_000_000, locale) }),
    size:
      name === undefined
        ? t("composer.refused.sizeOf", { size })
        : t("composer.refused.size", {
            name,
            size,
            source: megabytes(SOURCE_BYTES / 1024 / 1024, locale),
          }),
    name: t("composer.refused.name", { max: count(PICTURE_NAME_MAX, locale) }),
    count: t("composer.refused.count", { max: count(PICTURES_MAX, locale) }),
    total: t("composer.refused.total", {
      size: megabytes(PICTURES_BYTES_MAX / 1024 / 1024, locale),
    }),
    early: t("composer.refused.early"),
    unopened: t("composer.refused.unopened"),
    noText: t("composer.refused.noText", { name }),
    unreadable: t("composer.refused.unreadable", { name }),
    expanded: t("composer.refused.expanded", { name, size }),
    longText: t("composer.refused.longText", { name, max: count(DOCUMENT_TEXT_MAX, locale) }),
    textTotal: t("composer.refused.textTotal", { max: count(DOCUMENT_TEXT_MAX, locale) }),
    notReady: t("composer.refused.notReady"),
    pasteLong: t("composer.refused.pasteLong", { max: count(DOCUMENT_TEXT_MAX, locale) }),
    pasteOver: t("composer.refused.pasteOver", { max: count(MESSAGE_MAX, locale) }),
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
        draftField(draftKey)?.focus();
      }}
    >
      {t("composer.cancelWaiting")}
    </Button>
  );
}

interface DraftFilesNoteProps {
  readonly id: string;
  readonly attached: boolean;
}

export function DraftFilesNote({ id, attached }: DraftFilesNoteProps) {
  const { t } = useTranslation();
  return (
    <div role="status" className={attached ? undefined : "sr-only"}>
      {attached ? (
        <p id={id} className="text-small text-ink-muted">
          {t("composer.draftFiles")}
        </p>
      ) : null}
    </div>
  );
}

/** The line that says a long paste became a file, and the key that keeps the next one as it is. */
export function FoldedNote({ name }: { readonly name: string | undefined }) {
  const { t } = useTranslation();
  const keys = { ctrl: t("frame.keyCtrl"), shift: t("frame.keyShift") };
  return (
    <p
      role="status"
      data-part="paste-folded"
      className={name === undefined ? "sr-only" : "text-small text-ink-muted"}
    >
      {name === undefined
        ? null
        : t("composer.folded", {
            name: isolated(name),
            shortcut: chordLabel(PASTE_INLINE, onMac(), keys),
          })}
    </p>
  );
}

interface DraftLineProps {
  /** An alert says what went wrong. A status says what waits on the person. */
  readonly role: "alert" | "status";
  readonly words: string | null;
  readonly part?: string;
}

/** A line that says why the draft cannot go, or what stayed out of it. */
export function DraftLine({ role, words, part }: DraftLineProps) {
  const [line, icon] =
    role === "alert" ? ["text-danger", ""] : ["text-ink-muted", "text-attention"];
  // The region is there before its words, so a screen reader says them when they come.
  return (
    <p
      role={role}
      data-part={part}
      className={
        words === null
          ? "sr-only"
          : `flex max-h-[2lh] items-start gap-2 overflow-y-auto overscroll-contain text-small leading-5 ${line} ${FOCUS}`
      }
    >
      {words === null ? null : (
        <>
          <Icon icon={CircleAlert} className={`mt-0.5 ${icon}`} />
          <span className="min-w-0 wrap-anywhere">{words}</span>
        </>
      )}
    </p>
  );
}

export function RefusedNote({ refused }: { readonly refused: Refused | undefined }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const words = refused === undefined ? null : refusedWords(t, locale, refused);
  return <DraftLine role="alert" part="attach-refused" words={words} />;
}
