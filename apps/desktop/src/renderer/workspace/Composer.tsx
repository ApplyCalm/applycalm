import { type KeyboardEvent, type ReactNode, use, useRef } from "react";
import { inputDirection } from "@applycalm/ui";
import { FolderDialog, type FolderPicker } from "./FolderDialog.tsx";
import { useTranslation } from "react-i18next";
import type { Choices } from "../../shared/choices.ts";
import { ChoicesContext } from "../choices.ts";
import { onMac } from "../shortcuts.ts";
import { type BoxDraft, boxes, waiting } from "./box-draft.ts";
import { ComposerButtons } from "./ComposerButtons.tsx";
import {
  AttachButton,
  CancelWaiting,
  DraftFilesNote,
  FoldedNote,
  InterruptedFile,
  PictureStrip,
  RefusedNote,
} from "./ComposerPictures.tsx";
import type { Preview } from "./attachment-preview.ts";
import { DocumentList } from "./DocumentList.tsx";
import { LockedRow } from "./LockedPdf.tsx";
import { isLockedFile } from "./locked-pdf.ts";
import {
  COMPOSER_FIELD,
  enterDoes,
  type OffWith,
  offReasonOf,
  sendStateOf,
  writtenIn,
} from "./composer-send.ts";
import { useDraftKey, useKept } from "./kept.ts";
import { type AttachmentBlock, sizeOf } from "./picture-draft.ts";
import { type Send, useComposerSend } from "./use-composer-send.ts";
import { type PictureDraft, usePictureDraft } from "./use-picture-draft.ts";
import { usePictureIntake } from "./use-picture-intake.ts";

/**
 * Where the person writes to the agent, built as T3 Code's composer is: a card whose field grows
 * with its lines, over a foot with the agent picker and a round send button. While the
 * agent works and the box is empty, the button reads Stop. A line under the box says that what is
 * written goes to the AI provider (owner, 2026-12-07). With `attach`, the box takes files by
 * its paperclip, a paste and a drop, and shows them over the field until they go with the message.
 * What it holds and has not sent stays its application's when the person opens another (kept.ts).
 */
interface ComposerProps {
  readonly working: boolean;
  /** What the empty box asks for, when it is not a message to the agent at work. */
  readonly placeholder?: string;
  readonly off?: OffWith["off"];
  /** Sends the text written, which `canSend` allows, with the files attached to it. */
  readonly onSend?: Send;
  readonly canSend?: (text: string) => boolean;
  /** The most characters a message holds, which an off send button then names. */
  readonly max?: number;
  /** The run on screen, which a pressed Stop belongs to. */
  readonly run?: string | undefined;
  readonly attach?: "on" | AttachmentBlock;
  readonly picker?: FolderPicker;
  readonly onPreview?: (file: Preview) => void;
  /** The application whose row in the sidebar hands the box the files dropped on it. */
  readonly dropsOf?: string | undefined;
  /** The person's Stop, while the agent works. It fails when the stop could not be asked for. */
  readonly onStop?: () => Promise<void>;
  /** Controls of the box's foot before its button, such as the agent picker. */
  readonly tools?: ReactNode;
}

// Enter sends, and with Shift it starts a new line, as in T3 Code. A held Enter writes no line
// into the box the first press emptied.
function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>, sendKey: Choices["sendKey"]): void {
  const { key, shiftKey, altKey, metaKey, ctrlKey, repeat, keyCode } = event;
  const { isComposing } = event.nativeEvent;
  const press = { key, shiftKey, altKey, metaKey, ctrlKey, repeat, isComposing, keyCode };
  const does = enterDoes(press, sendKey, event.currentTarget.value, onMac());
  if (does === "leave") return;
  event.preventDefault();
  if (does === "send") event.currentTarget.form?.requestSubmit();
}

// Its edge and ground are named once each: of two colours for one property, the stylesheet's
// order picks, not the order written here.
const BOX = "flex flex-col rounded-sheet border focus-within:border-accent";
const BOX_AT_REST = "border-line-strong bg-raised";
const BOX_UNDER_FILES = "border-accent bg-sunken";
// Two lines when empty, then a line for each line written, up to the height T3 Code's field takes.
const FIELD =
  "field-sizing-content min-h-16 min-w-0 resize-none bg-transparent px-4 pt-3 pb-2 text-body outline-none placeholder:text-ink-muted";

// Leave space for a whole action or a match below Find in a short window.
function fieldHeight(documents: number, pictures: number, warning: boolean) {
  if (documents && pictures) return "max-h-16";
  if (documents) return warning ? "max-h-16" : "max-h-28";
  if (pictures) return warning ? "max-h-24" : "max-h-36";
  return "max-h-52";
}

/** The draft's files that are no pictures, as the rows of a list. */
function rowsOf(draft: PictureDraft, onPreview: ComposerProps["onPreview"]) {
  return draft.pictures
    .filter((file) => !("address" in file) && !isLockedFile(file))
    .map((file) => {
      const opens = file.kind === "pdf" || file.kind === "txt";
      const row = { id: file.key, name: file.name, size: sizeOf(file) };
      return opens && onPreview ? { ...row, onOpen: () => onPreview(file) } : row;
    });
}

/** The locked PDFs of the draft, each with what asks for its password. */
function lockedOf(draft: PictureDraft, draftKey: string, onPreview: ComposerProps["onPreview"]) {
  return draft.pictures.filter(isLockedFile).map((file) => ({
    file,
    onUnlock: onPreview && (() => onPreview({ file, draft: draftKey })),
  }));
}

/** The box's pictures: the draft, how pictures reach it, and the words the empty field shows. */
function usePictures(
  {
    attach,
    dropsOf,
    picker,
    onPreview,
    max,
  }: Pick<ComposerProps, "attach" | "dropsOf" | "picker" | "onPreview" | "max">,
  draftKey: string,
) {
  const { t } = useTranslation();
  const block = attach === "on" ? undefined : attach;
  const draft = usePictureDraft(block, draftKey);
  const takes = attach !== undefined;
  const [queued] = useKept(waiting, draftKey);
  const { preparing } = draft;
  const ready = draft.pictures.filter((file) => "address" in file);
  const locked = lockedOf(draft, draftKey, onPreview);
  const intake = usePictureIntake(
    draft,
    max,
    takes ? dropsOf : undefined,
    attach === "on" ? picker : undefined,
  );
  return {
    draft,
    field: useRef<HTMLTextAreaElement>(null),
    picker,
    onPreview,
    chooser: {
      onFiles: (picked: readonly File[]) => void draft.add(picked),
      onFolder: (picked: readonly File[]) => picker?.choose({ picked }),
      early: block !== undefined,
      onEarly: () => block && draft.refuse({ reason: block }),
    },
    waiting: takes && queued > 0,
    warning:
      takes &&
      (queued > 0 ||
        draft.refused !== undefined ||
        draft.folded !== undefined ||
        draft.interrupted.length > 0 ||
        locked.length > 0),
    pictures: preparing ? [...ready, preparing] : ready,
    documents: rowsOf(draft, onPreview),
    locked,
    takes,
    remove: (key: string) => {
      draft.remove(key);
      document.getElementById(COMPOSER_FIELD)?.focus();
    },
    over: takes && intake.over,
    drop: takes ? intake.drop : {},
    onPaste: takes ? intake.onPaste : undefined,
    onKeyDown: takes ? intake.onKeyDown : undefined,
    // A message with files needs words, and the empty field says so.
    asks: draft.pictures.length > 0 ? t("composer.placeholderPictures") : undefined,
  };
}

/** The line that says the last message was not kept, over the box its words came back to. */
function UnsentNote({ unsent }: { readonly unsent: BoxDraft["unsent"] }) {
  const { t } = useTranslation();
  // The region is there before its words, so a screen reader says them when they come.
  return (
    <p role="alert" data-part="not-sent" className={unsent ? "text-small text-danger" : "sr-only"}>
      {unsent === "agentChanged"
        ? t("composer.agentChanged")
        : unsent
          ? t("composer.notSent")
          : null}
    </p>
  );
}

interface Held {
  readonly text: string;
  readonly busy: boolean;
  readonly draft: PictureDraft;
}

/** What the box's buttons go by: whether it sends, what it holds and why its button is off. */
function sendingOf(props: ComposerProps, { text, busy, draft }: Held) {
  const { off, onSend, canSend, max } = props;
  const sends = onSend !== undefined;
  const interrupted = draft.interrupted.length > 0;
  const pictured = draft.pictures.length > 0;
  const locked = draft.pictures.some(isLockedFile);
  const { reading } = draft;
  const held = busy || reading || interrupted || locked;
  return {
    ...sendStateOf({ off: off !== undefined || held, sends, canSend }, text),
    why: offReasonOf({ off, busy, reading, interrupted, locked, pictured, max }, text),
    // A draft cannot be queued until the job loads. Keep Stop within reach.
    written: off === undefined && writtenIn({ sends, pictured }, text),
  };
}

function DraftFiles({
  files,
  warning,
}: {
  readonly files: ReturnType<typeof usePictures>;
  readonly warning: boolean;
}) {
  const { t } = useTranslation();
  const { draft, pictures, documents, remove } = files;
  return (
    <>
      <PictureStrip pictures={pictures} onRemove={remove} onPreview={files.onPreview} />
      {files.picker ? (
        <FolderDialog picker={files.picker} field={files.field} attach={files.chooser.onFiles} />
      ) : null}
      <DocumentList files={documents} onRemove={remove} compact={warning && pictures.length > 0}>
        {[
          ...draft.interrupted.map(({ key: id, name }) => (
            <InterruptedFile
              key={id}
              {...files.chooser}
              name={name}
              replace={(file) => draft.replace(id, file)}
              remove={() => remove(id)}
            />
          )),
          ...files.locked.map(({ file: { key: id, name }, onUnlock }) => (
            <LockedRow key={id} name={name} onUnlock={onUnlock} remove={() => remove(id)} />
          )),
        ]}
      </DocumentList>
      <p
        role="alert"
        className={draft.interrupted.length > 0 ? "text-small text-danger" : "sr-only"}
      >
        {draft.interrupted.length > 0 ? t("composer.off.interrupted") : null}
      </p>
      <p
        role="status"
        className={files.locked.length > 0 ? "text-small text-ink-muted" : "sr-only"}
      >
        {files.locked.length > 0 ? t("composer.off.locked") : null}
      </p>
    </>
  );
}

export function Composer(props: ComposerProps) {
  const { working, placeholder, onSend, onStop, tools, run, max } = props;
  const { t } = useTranslation();
  const { sendKey } = use(ChoicesContext);
  const key = useDraftKey();
  const [{ text, unsent, sending: busy = false }, change] = useKept(boxes, key);
  const files = usePictures(props, key);
  const { draft, pictures, documents, takes, over } = files;
  const rows = documents.length + draft.interrupted.length + files.locked.length;
  const attached = files.waiting || pictures.length > 0 || rows > 0;
  const submit = useComposerSend({ key, send: onSend, draft, change });
  const { ready, ...shows } = sendingOf(props, { text, busy, draft });
  const warning = unsent !== false || files.warning;
  const height = fieldHeight(rows, pictures.length, warning);
  return (
    <div {...files.drop} className="mx-4 mb-3 flex flex-col gap-2">
      <DraftFiles files={files} warning={warning} />
      <DraftFilesNote attached={attached} />
      {files.waiting ? <CancelWaiting draftKey={key} /> : null}
      {takes ? <FoldedNote name={draft.folded} /> : null}
      {takes ? <RefusedNote refused={draft.refused} /> : null}
      <UnsentNote unsent={unsent} />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) submit(text.trim());
        }}
        data-over={over ? "" : undefined}
        className={`${BOX} ${over ? BOX_UNDER_FILES : BOX_AT_REST}`}
      >
        <label htmlFor={COMPOSER_FIELD} className="sr-only">
          {t("composer.label")}
        </label>
        <textarea
          ref={files.field}
          id={COMPOSER_FIELD}
          dir={inputDirection(text)}
          aria-describedby={attached ? "composer-note draft-files-note" : "composer-note"}
          placeholder={files.asks ?? placeholder ?? t("composer.placeholder")}
          value={text}
          onChange={({ target }) => change((now) => ({ ...now, text: target.value }))}
          onKeyDown={(event) => {
            files.onKeyDown?.(event);
            sendOnEnter(event, sendKey);
          }}
          onPaste={files.onPaste}
          className={`${FIELD} ${height}`}
        />
        <div className="flex items-center gap-2 px-2 pb-2">
          {takes ? <AttachButton {...files.chooser} /> : null}
          <div className="flex min-w-0 flex-1 justify-end rtl:justify-start">{tools}</div>
          <ComposerButtons {...shows} {...{ working, busy, run, max, onStop }} />
        </div>
      </form>
      <p id="composer-note" className="text-small text-ink-muted">
        {takes ? t("composer.toProviderWithPictures") : t("composer.toProvider")}
      </p>
    </div>
  );
}
