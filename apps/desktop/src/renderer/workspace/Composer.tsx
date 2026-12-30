import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  use,
  useRef,
} from "react";
import { inputDirection } from "@applycalm/ui";
import { FolderDialog, type FolderPicker } from "./FolderDialog.tsx";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { ChoicesContext } from "../choices.ts";
import { onMac } from "../shortcuts.ts";
import { sendAsk } from "./ask-send.ts";
import { type BoxDraft, boxes } from "./box-draft.ts";
import { ComposerButtons } from "./ComposerButtons.tsx";
import { BOX, BOX_AT_REST, BOX_UNDER_FILES, FIELD } from "./composer-look.ts";
import { AttachButton, DraftFilesNote } from "./ComposerPictures.tsx";
import type { Preview } from "./attachment-preview.ts";
import { DraftFiles } from "./DraftFiles.tsx";
import { DraftFields } from "./FieldChips.tsx";
import { justHanded } from "./handed-focus.ts";
import { isLockedFile } from "./locked-pdf.ts";
import {
  COMPOSER_FIELD,
  enterInField,
  intoTurn,
  needsMod,
  type OffWith,
  offReasonOf,
  sendStateOf,
  writtenIn,
} from "./composer-send.ts";
import { useDraftKey, useKept } from "./kept.ts";
import { CommandMenu } from "./CommandMenu.tsx";
import { DraftMentions } from "./MentionChips.tsx";
import { type MenuInFoot, OpenedByBoxContext, useMenuInFoot } from "./menu-ask.ts";
import { AskedModelNote, ModelMenu } from "./ModelMenu.tsx";
import { type AttachmentBlock, pastRoom } from "./picture-draft.ts";
import { type Send, useComposerSend } from "./use-composer-send.ts";
import { useDraftFiles } from "./use-draft-files.ts";
import type { PictureDraft } from "./use-picture-draft.ts";
import { useSavedLine } from "./use-saved-line.ts";
import { type BoxMenus, useBoxMenus } from "./use-box-menus.ts";
import { useNoRoom } from "./use-no-room.ts";
import type { Asking } from "./use-model-menu.ts";
import type { RecallOf } from "./use-recall.ts";
import type { Aside, Clearing } from "./use-slash-menu.ts";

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
  /** The notice over the box, which describes it too, and who gets the words while it shows. */
  readonly notice?: { readonly id: string; readonly goesTo: string } | undefined;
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
  /** The agent has not answered that Stop, so the next one ends its program. */
  readonly ignoresStop?: boolean;
  /** The turn at work was told to stop, and has not ended. */
  readonly stopping?: boolean;
  /** The box holds a queued message to change, in place of a new one (QueuedComposer.tsx). */
  readonly editing?: boolean;
  /** The turn at work takes words, so a message with no files goes into it (job-steer.ts). */
  readonly takesWords?: boolean;
  /** The box takes /clear, by its "/" menu or written as the whole message. */
  readonly clearing?: Clearing | undefined;
  /** The box takes /side and /btw, which open the side chat (side-box.ts). */
  readonly aside?: Aside | undefined;
  /** Where "Send and go to next" goes on to, read as the message goes (next-waiting.ts). */
  readonly goOn?: (() => (() => void) | undefined) | undefined;
  /** The box takes "@" with a model's name, which asks a helper on it. */
  readonly asking?: Asking | undefined;
  /** The application whose messages may mention others and the profile with "@". */
  readonly mentioning?: string | undefined;
  /** The messages the person sent here, which Up in the empty box brings back (use-recall.ts). */
  readonly sent?: RecallOf["sent"];
  /** Controls of the box's foot before its button: the agent menu, which /model opens, and others. */
  readonly tools?: ReactNode;
}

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
  const [noRoom, locale] = [useNoRoom(), useLocale()];
  const says = () => {
    if (typeof unsent === "object")
      return "noRoom" in unsent
        ? noRoom(unsent.noRoom)
        : t("composer.someStarted", { count: unsent.started, n: count(unsent.started, locale) });
    if (unsent === "agentChanged") return t("composer.agentChanged");
    if (unsent === "alreadyRead") return t("composer.alreadyRead");
    if (unsent === "notCleared") return t("composer.notCleared");
    if (unsent === "notRewound") return t("composer.notRewound");
    if (unsent === "helperLimit") return t("composer.helperLimit");
    if (unsent === "helperNoRun") return t("composer.helperNoRun");
    if (unsent === "helperChanged") return t("composer.helperChanged");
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
  readonly box: BoxDraft;
  readonly draft: PictureDraft;
}

/** How many fields and mentions the message names, each a chip over the box. */
const namesOf = ({ fields, mentions }: BoxDraft): number => fields.length + mentions.length;

/** What the box's buttons go by: whether it sends, what it holds and why its button is off. */
function sendingOf(props: ComposerProps, { box, draft }: Held) {
  const { text, sending: busy = false } = box;
  const asks = box.asks !== undefined;
  const pointed = namesOf(box) > 0;
  const { off, onSend, canSend, max } = props;
  const sends = onSend !== undefined;
  const interrupted = draft.interrupted.length > 0;
  const pictured = draft.pictures.length > 0;
  const locked = draft.pictures.some(isLockedFile);
  const { reading } = draft;
  const past = pastRoom(draft.pictures);
  const askFiles = asks && (pictured || reading || interrupted);
  const askFields = asks && box.fields.length > 0;
  const askMentions = asks && box.mentions.length > 0;
  const told = askFiles || askFields || askMentions;
  const held = busy || told || reading || interrupted || locked || past;
  const waits = { busy, askFiles, askFields, askMentions, reading, interrupted, locked };
  return {
    ...sendStateOf({ off: off !== undefined || held, sends, canSend }, text),
    why: offReasonOf({ off, ...waits, pastRoom: past, pictured, pointed, max }, text),
    // A draft cannot be queued until the job loads. Keep Stop within reach.
    written: off === undefined && writtenIn({ sends, pictured, pointed }, text),
    ignoresStop: props.ignoresStop === true,
    stopping: props.stopping === true,
  };
}

type PasteKey = ReturnType<typeof useDraftFiles>["onKeyDown"];

interface WayOf {
  /** The turn at work takes the message as it is. */
  readonly takesIt: boolean;
  readonly working: boolean;
  readonly text: string;
  /** It asks a helper. */
  readonly asks: boolean;
  readonly goOn: ComposerProps["goOn"];
}

/**
 * Which way the message `text` goes: into the turn at work with `takesIt`, or to the queue, as the
 * person chose in Settings, and the other way where the press asks for it. A paste's shortcut hears
 * each key first.
 */
function useWay({ takesIt, working, text, asks, goOn }: WayOf, pasteKey: PasteKey) {
  const { sendKey, whileWorking } = use(ChoicesContext);
  // Each press on the button or a key says which way it asks for, before the form submits.
  const other = useRef(false);
  // A helper answers in this feed, so a message that asks one stays on this application.
  const goesOn = goOn !== undefined && !asks;
  return {
    steersNow: () => takesIt && intoTurn(whileWorking, other.current),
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
      steers: takesIt && intoTurn(whileWorking, false),
      bothWays: takesIt,
      modSends: needsMod(sendKey, text),
      onOther: (asked: boolean) => (other.current = asked),
    },
  };
}

/** What the empty field of a message that holds more than words asks for, as it needs words. */
function useNeeds(box: BoxDraft) {
  const { t } = useTranslation();
  if (namesOf(box) > 0) return t("composer.placeholderFields");
  return box.pictures.length > 0 ? t("composer.placeholderPictures") : undefined;
}

interface FieldProps extends ComponentProps<"textarea"> {
  readonly text: string;
  readonly change: (by: (now: BoxDraft) => BoxDraft) => void;
  readonly menus: BoxMenus;
  readonly editing: boolean;
}

/** The box's field, whose keys go to an open menu first. */
function Field({ text, change, menus, editing, onKeyDown, placeholder, ...rest }: FieldProps) {
  const { t } = useTranslation();
  return (
    <>
      <label htmlFor={COMPOSER_FIELD} className="sr-only">
        {editing ? t("composer.editLabel") : t("composer.label")}
      </label>
      <textarea
        {...rest}
        {...menus.field}
        id={COMPOSER_FIELD}
        dir={inputDirection(text)}
        placeholder={placeholder ?? t("composer.placeholder")}
        value={text}
        onChange={(event) => {
          const { value } = event.target;
          menus.onChange(event);
          change((now) => ({ ...now, text: value }));
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && justHanded()) event.preventDefault();
          else if (!menus.takesKey(event)) onKeyDown?.(event);
        }}
      />
    </>
  );
}

interface AboveProps extends Pick<BoxDraft, "unsent"> {
  readonly draftKey: string;
  readonly files: ReturnType<typeof useDraftFiles>;
  readonly picker: FolderPicker | undefined;
  readonly field: RefObject<HTMLTextAreaElement | null>;
  readonly editing: boolean;
  readonly warning: boolean;
  readonly menus: BoxMenus;
}

/** What stands over the box: its files, its fields, what it mentions, and why the last message was not kept. */
function AboveBox({
  draftKey,
  files,
  picker,
  field,
  unsent,
  editing,
  warning,
  menus: { removal },
}: AboveProps) {
  return (
    <>
      {picker ? (
        <FolderDialog picker={picker} field={field} attach={files.chooser.onFiles} />
      ) : null}
      <DraftFiles files={files} warning={warning} />
      <DraftFields draftKey={draftKey} />
      <DraftMentions
        draftKey={draftKey}
        removed={removal.removed}
        onRemove={removal.removeMention}
      />
      <UnsentNote unsent={unsent} editing={editing} />
      <DraftFilesNote id="draft-files-note" attached={files.attached} />
    </>
  );
}

/** What a screen reader says of the box after its name. */
const describedBy = (notice: ComposerProps["notice"], attached: boolean): string =>
  [notice?.id, "composer-note", attached ? "draft-files-note" : undefined]
    .filter((id) => id !== undefined)
    .join(" ");

/** What the empty field asks for, and the line under the box that says who gets the words. */
function useBoxWords(props: ComposerProps, { draftKey, asks, box, takes }: BoxState) {
  const { t } = useTranslation();
  const saved = useSavedLine(draftKey, box);
  const needs = useNeeds(box);
  const own = props.mentioning ? t("composer.placeholderMentions") : undefined;
  const alone = takes
    ? t("composer.toProviderWithPictures")
    : (props.notice?.goesTo ?? t("composer.toProvider"));
  const provider = box.mentions.length > 0 ? t("composer.mention.toProvider") : alone;
  return {
    placeholder: asks ? t("composer.placeholderAsk") : (needs ?? props.placeholder ?? own),
    note: saved ?? (asks ? t("composer.toHelper") : provider),
  };
}

/** The controls beside the paperclip, which go by the room this gives them. */
function Tools({ menu, children }: { readonly menu: MenuInFoot; readonly children: ReactNode }) {
  return (
    <OpenedByBoxContext value={menu.take}>
      <div className="@container/tools flex min-w-0 flex-1 justify-end rtl:justify-start">
        {children}
      </div>
    </OpenedByBoxContext>
  );
}

type MenusOf = Omit<Parameters<typeof useBoxMenus>[0], "commands">;

/** The menus the box's words open, and the agent menu in its foot, which /model opens. */
function useMenus({ tools, editing, clearing, aside }: ComposerProps, box: MenusOf) {
  const agentMenu = useMenuInFoot();
  // No command opens over a change of a queued message's words.
  const openModels = tools && !editing ? () => agentMenu.open(box.field.current) : undefined;
  return { agentMenu, menus: useBoxMenus({ ...box, commands: { openModels, clearing, aside } }) };
}

interface BoxState {
  readonly draftKey: string;
  readonly asks: boolean;
  readonly box: BoxDraft;
  readonly takes: boolean;
}

export function Composer(props: ComposerProps) {
  const { working, onStop, tools, run, max, picker, asking, editing = false } = props;
  const key = useDraftKey();
  const [box, change] = useKept(boxes, key);
  const { text, asks: model, unsent, sending: busy = false, held = false } = box;
  const files = useDraftFiles(props, key);
  const field = useRef<HTMLTextAreaElement>(null);
  const { draft, pictures, rows, attached, takes, over } = files;
  const asks = model !== undefined;
  const words = useBoxWords(props, { draftKey: key, asks, box, takes });
  const submit = useComposerSend({ key, send: props.onSend, draft, change });
  const takesIt = props.takesWords === true && !attached && namesOf(box) === 0;
  const way = useWay({ takesIt, working, text, asks, goOn: props.goOn }, files.onKeyDown);
  const { ready, ...shows } = { ...sendingOf(props, { box, draft }), ...way.button };
  const { agentMenu, menus } = useMenus(props, { ...props, box, change, field, draftKey: key });
  const sendNow = () => {
    // A command is no message, so what holds a message back does not hold it.
    if (menus.commands.takesSend()) field.current?.focus();
    else if (!ready) return;
    // A message that names a model never goes to the application's own agent.
    else if (model === undefined) submit(text.trim(), way.steersNow(), way.next());
    else if (asking) void sendAsk(key, { text: text.trim(), model }, asking.ask);
  };
  const warning = unsent !== false || files.warning;
  return (
    <div {...files.drop} className="mx-4 mb-3 flex flex-col gap-2">
      <AboveBox draftKey={key} {...{ files, picker, field, unsent, editing, warning, menus }} />
      <AskedModelNote model={model} held={held} onRemove={menus.removeModel} />
      <div className="relative">
        <CommandMenu menu={menus.commands} />
        <ModelMenu menu={menus.models} />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            sendNow();
          }}
          data-draft={key}
          data-over={over ? "" : undefined}
          className={`${BOX} ${over ? BOX_UNDER_FILES : BOX_AT_REST}`}
        >
          <Field
            {...{ ref: field, text, change, menus, editing }}
            placeholder={words.placeholder}
            aria-describedby={describedBy(props.notice, attached)}
            readOnly={held || (editing && busy)}
            onKeyDown={way.onKeyDown}
            onPaste={files.onPaste}
            className={`${FIELD} ${fieldHeight(rows + namesOf(box), pictures.length, warning)}`}
          />
          <ComposerButtons {...shows} {...{ working, busy, run, max, onStop, editing, asks }}>
            {takes ? <AttachButton {...files.chooser} /> : null}
            <Tools menu={agentMenu}>{tools}</Tools>
          </ComposerButtons>
        </form>
      </div>
      <p id="composer-note" className="text-small text-ink-muted">
        {words.note}
      </p>
    </div>
  );
}
