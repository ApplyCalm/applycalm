import { type ComponentProps, type KeyboardEvent, type ReactNode, use, useRef } from "react";
import { inputDirection } from "@applycalm/ui";
import { FolderDialog, type FolderPicker } from "./FolderDialog.tsx";
import { useTranslation } from "react-i18next";
import { ChoicesContext } from "../choices.ts";
import { onMac } from "../shortcuts.ts";
import { type BoxDraft, boxes } from "./box-draft.ts";
import { ComposerButtons } from "./ComposerButtons.tsx";
import { AttachButton, DraftFilesNote } from "./ComposerPictures.tsx";
import type { Preview } from "./attachment-preview.ts";
import { DraftFiles } from "./DraftFiles.tsx";
import { isLockedFile } from "./locked-pdf.ts";
import {
  COMPOSER_FIELD,
  enterInField,
  needsMod,
  type OffWith,
  offReasonOf,
  sendStateOf,
  writtenIn,
} from "./composer-send.ts";
import { useDraftKey, useKept } from "./kept.ts";
import { CommandMenu } from "./CommandMenu.tsx";
import { type AttachmentBlock, pastRoom } from "./picture-draft.ts";
import { type Send, useComposerSend } from "./use-composer-send.ts";
import { useDraftFiles } from "./use-draft-files.ts";
import type { PictureDraft } from "./use-picture-draft.ts";
import { type Clearing, type SlashMenu, useSlashMenu } from "./use-slash-menu.ts";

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
  readonly attach?: "on" | AttachmentBlock | undefined;
  readonly picker?: FolderPicker;
  readonly onPreview?: (file: Preview) => void;
  /** The application whose row in the sidebar hands the box the files dropped on it. */
  readonly dropsOf?: string | undefined;
  /** The person's Stop, while the agent works. It fails when the stop could not be asked for. */
  readonly onStop?: () => Promise<void>;
  /** The box holds a queued message to change, in place of a new one (QueuedComposer.tsx). */
  readonly editing?: boolean;
  /** The turn at work takes words, so a message with no files goes into it (job-steer.ts). */
  readonly takesWords?: boolean;
  /** The box takes /clear, by its "/" menu or written as the whole message. */
  readonly clearing?: Clearing | undefined;
  /** Where "Send and go to next" goes on to, read as the message goes (next-waiting.ts). */
  readonly goOn?: (() => (() => void) | undefined) | undefined;
  /** Controls of the box's foot before its button, such as the agent picker. */
  readonly tools?: ReactNode;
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

/** The line that says the last message was not kept, over the box its words came back to. */
function UnsentNote({ unsent, editing }: Pick<BoxDraft, "unsent"> & { readonly editing: boolean }) {
  const { t } = useTranslation();
  const says = () => {
    if (unsent === "agentChanged") return t("composer.agentChanged");
    if (unsent === "alreadyRead") return t("composer.alreadyRead");
    if (unsent === "notCleared") return t("composer.notCleared");
    return editing ? t("composer.notSaved") : t("composer.notSent");
  };
  // The region is there before its words, so a screen reader says them when they come.
  return (
    <p role="alert" data-part="not-sent" className={unsent ? "text-small text-danger" : "sr-only"}>
      {unsent ? says() : null}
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
  const past = pastRoom(draft.pictures);
  const held = busy || reading || interrupted || locked || past;
  const waits = { busy, reading, interrupted, locked, pastRoom: past };
  return {
    ...sendStateOf({ off: off !== undefined || held, sends, canSend }, text),
    why: offReasonOf({ off, ...waits, pictured, max }, text),
    // A draft cannot be queued until the job loads. Keep Stop within reach.
    written: off === undefined && writtenIn({ sends, pictured }, text),
  };
}

type PasteKey = ReturnType<typeof useDraftFiles>["onKeyDown"];

interface WayOf {
  /** The turn at work takes the message as it is. */
  readonly steers: boolean;
  readonly working: boolean;
  readonly text: string;
  readonly goOn: ComposerProps["goOn"];
}

/**
 * Which way the message `text` goes: into the turn at work with `steers`, unless the press asks to
 * queue it. A paste's shortcut hears each key first.
 */
function useWay({ steers, working, text, goOn }: WayOf, pasteKey: PasteKey) {
  const { sendKey } = use(ChoicesContext);
  // Each press on the button or a key says which way it asks for, before the form submits.
  const other = useRef(false);
  const goesOn = goOn !== undefined;
  return {
    steersNow: () => steers && !other.current,
    next: () => (other.current && !working ? goOn?.() : undefined),
    onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => {
      pasteKey?.(event);
      const { key, shiftKey, altKey, metaKey, ctrlKey, repeat, keyCode } = event;
      const { isComposing } = event.nativeEvent;
      const press = { key, shiftKey, altKey, metaKey, ctrlKey, repeat, isComposing, keyCode };
      const asked = enterInField(press, { sendKey, text, working, goesOn }, onMac());
      other.current = asked.other;
      if (asked.does !== "leave") event.preventDefault();
      if (asked.does === "send") event.currentTarget.form?.requestSubmit();
    },
    button: {
      steers,
      modSends: needsMod(sendKey, text),
      onOther: (asked: boolean) => (other.current = asked),
    },
  };
}

interface FieldProps extends ComponentProps<"textarea"> {
  readonly text: string;
  readonly change: (by: (now: BoxDraft) => BoxDraft) => void;
  readonly menu: SlashMenu;
  readonly editing: boolean;
}

/** The box's field, whose keys go to the "/" menu first while it is open. */
function Field({ text, change, menu, editing, onKeyDown, placeholder, ...rest }: FieldProps) {
  const { t } = useTranslation();
  return (
    <>
      <label htmlFor={COMPOSER_FIELD} className="sr-only">
        {editing ? t("composer.editLabel") : t("composer.label")}
      </label>
      <textarea
        {...rest}
        {...menu.field}
        id={COMPOSER_FIELD}
        dir={inputDirection(text)}
        placeholder={placeholder ?? t("composer.placeholder")}
        value={text}
        onChange={(event) => {
          const { value } = event.target;
          menu.onSelect(event);
          change((now) => ({ ...now, text: value }));
        }}
        onKeyDown={(event) => {
          if (!menu.takesKey(event)) onKeyDown?.(event);
        }}
      />
    </>
  );
}

export function Composer(props: ComposerProps) {
  const { working, onSend, onStop, tools, run, max, picker, editing = false } = props;
  const { t } = useTranslation();
  const key = useDraftKey();
  const [{ text, unsent, sending: busy = false }, change] = useKept(boxes, key);
  const files = useDraftFiles(props, key);
  const field = useRef<HTMLTextAreaElement>(null);
  const { draft, pictures, rows, attached, takes, over } = files;
  // A message with files needs words, and the empty field says so.
  const asks = draft.pictures.length > 0 ? t("composer.placeholderPictures") : props.placeholder;
  const submit = useComposerSend({ key, send: onSend, draft, change });
  const steers = props.takesWords === true && !attached;
  const way = useWay({ steers, working, text, goOn: props.goOn }, files.onKeyDown);
  const { ready, ...shows } = { ...sendingOf(props, { text, busy, draft }), ...way.button };
  const menu = useSlashMenu({ text, change, clearing: props.clearing });
  const warning = unsent !== false || files.warning;
  const height = fieldHeight(rows, pictures.length, warning);
  return (
    <div {...files.drop} className="mx-4 mb-3 flex flex-col gap-2">
      {picker ? (
        <FolderDialog picker={picker} field={field} attach={files.chooser.onFiles} />
      ) : null}
      <DraftFiles files={files} warning={warning} />
      <UnsentNote unsent={unsent} editing={editing} />
      <DraftFilesNote id="draft-files-note" attached={attached} />
      <div className="relative">
        <CommandMenu menu={menu} />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            // A command is no message, so what holds a message back does not hold it.
            if (menu.takesSend()) field.current?.focus();
            else if (ready) submit(text.trim(), way.steersNow(), way.next());
          }}
          data-draft={key}
          data-over={over ? "" : undefined}
          className={`${BOX} ${over ? BOX_UNDER_FILES : BOX_AT_REST}`}
        >
          <Field
            {...{ ref: field, text, change, menu, editing }}
            placeholder={asks}
            aria-describedby={attached ? "composer-note draft-files-note" : "composer-note"}
            readOnly={editing && busy}
            onKeyDown={way.onKeyDown}
            onPaste={files.onPaste}
            className={`${FIELD} ${height}`}
          />
          <div className="flex items-center gap-2 px-2 pb-2">
            {takes ? <AttachButton {...files.chooser} /> : null}
            <div className="flex min-w-0 flex-1 justify-end rtl:justify-start">{tools}</div>
            <ComposerButtons {...shows} {...{ working, busy, run, max, onStop, editing }} />
          </div>
        </form>
      </div>
      <p id="composer-note" className="text-small text-ink-muted">
        {takes ? t("composer.toProviderWithPictures") : t("composer.toProvider")}
      </p>
    </div>
  );
}
