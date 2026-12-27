// The messages put aside in an application, which the person reads of as drafts: a button in the
// message box's foot with their number, and the list it opens over the box, as T3 Code's
// ComposerStashBadge and its menu.
import { Popover } from "@base-ui/react/popover";
import { STASH_MOST, type StashedMessage } from "@applycalm/core/stashed-message";
import { StickyNote, Trash2 } from "lucide-react";
import {
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useContext,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Button, FOCUS, Icon, IconButton, useInertBehind } from "@applycalm/ui";
import { clockOrDay, count, isolated, listed } from "../format.ts";
import { useLanguage, useLocale } from "../i18n.ts";
import { ReadFailed } from "../ReadFailed.tsx";
import { chordLabel, onMac, pressedChord, STASH, UNDO, withShortcut } from "../shortcuts.ts";
import { DraftOwnerContext } from "./kept.ts";
import { titleOf } from "./mention-words.ts";
import { snippetOf } from "./stash.ts";
import { useFieldWords } from "./use-field-words.ts";
import { type StashMenuState, useStash } from "./use-stash.ts";

const TRIGGER =
  "me-2 inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1 rounded-control px-2 text-small text-ink-muted hover:bg-lit hover:text-ink data-popup-open:bg-lit";

interface TriggerProps {
  readonly stash: StashMenuState;
  readonly trigger: RefObject<HTMLButtonElement | null>;
}

function StashTrigger({ stash, trigger }: TriggerProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const total = count(stash.held.length, locale);
  return (
    <Popover.Trigger
      ref={trigger}
      data-part="stash"
      title={withShortcut(t, t("composer.stash.title"), STASH)}
      className={`${TRIGGER} ${FOCUS}`}
    >
      <Icon icon={StickyNote} />
      {/* The icon and the number stand alone where the two pickers after them need the room. */}
      <span data-part="stash-word" className="@max-[22rem]/tools:sr-only">
        {t("composer.stash.short")}
      </span>
      {stash.held.length === 0 ? null : <span data-part="stash-count">{total}</span>}
    </Popover.Trigger>
  );
}

// The list cuts what is drawn outside its edges.
const INSIDE = "focus-visible:-outline-offset-2!";

interface RowProps {
  readonly message: StashedMessage;
  readonly now: Date;
  readonly stash: StashMenuState;
}

/** One message: a press on its words takes it back, and the bin takes it out of the list. */
function StashRow({ message, now, stash }: RowProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const language = useLanguage();
  const fieldWords = useFieldWords();
  const named = message.fields.map((field) => fieldWords(field, message.fields).whole);
  const mentions = message.mentions ?? [];
  const all = [...named, ...mentions.map((mention) => titleOf(t, mention))];
  const words = snippetOf(message, listed(all, language));
  const fields = named.length;
  return (
    <li className="flex items-center gap-1 focus-within:rounded-control focus-within:bg-lit">
      <button
        type="button"
        data-part="take-back"
        disabled={stash.takeBlock !== undefined}
        aria-label={t("composer.stash.takeBack", { words: isolated(words) })}
        title={t("composer.stash.takeBack", { words: isolated(words) })}
        onClick={() => void stash.take(message)}
        className={`flex min-w-0 flex-1 flex-col items-stretch rounded-control px-2 py-1.5 text-start text-body enabled:hover:bg-lit disabled:text-ink-muted ${FOCUS} ${INSIDE}`}
      >
        <bdi dir="auto" className="truncate text-start">
          {words}
        </bdi>
        <span className="flex gap-3 text-small text-ink-muted">
          <span>{clockOrDay(new Date(message.at), now, locale)}</span>
          {fields === 0 ? null : (
            <span>{t("composer.stash.fields", { total: count(fields, locale) })}</span>
          )}
          {mentions.length === 0 ? null : (
            <span>{t("composer.stash.mentions", { total: count(mentions.length, locale) })}</span>
          )}
        </span>
      </button>
      <IconButton
        icon={Trash2}
        data-part="drop-stashed"
        className={INSIDE}
        name={t("composer.stash.drop", { words: isolated(words) })}
        onClick={(event) => {
          // The next row moves under the pointer, so a double press takes out one. The menu itself
          // gets the keys (Base UI's restoreFocus), so a held Enter takes out one too.
          if (event.detail <= 1) void stash.drop(message);
        }}
      />
    </li>
  );
}

function useShortcut(chord: typeof STASH): string {
  const { t } = useTranslation();
  return chordLabel(chord, onMac(), { ctrl: t("frame.keyCtrl"), shift: t("frame.keyShift") });
}

/** Why the box's message stays where it is, or a message stays in the list. */
function useWhy(stash: StashMenuState): string | undefined {
  const { block, takeBlock, written, held, read, deleted } = stash;
  const { t } = useTranslation();
  const locale = useLocale();
  const shortcut = useShortcut(STASH);
  if (written && block === "files") return t("composer.stash.files");
  if (block === "model" || takeBlock === "model") return t("composer.stash.model");
  if (block === "sending" || takeBlock === "sending") return t("composer.sending");
  if (block === "full") return t("composer.stash.full", { total: count(STASH_MOST, locale) });
  return read && held.length === 0 && deleted.length === 0 && !written
    ? t("composer.stash.empty", { shortcut })
    : undefined;
}

function StashList({ stash }: { readonly stash: StashMenuState }) {
  const { t } = useTranslation();
  const [now] = useState(() => new Date());
  if (stash.held.length === 0) return null;
  return (
    <ul aria-label={t("composer.stash.title")} className="flex min-h-0 flex-col overflow-y-auto">
      {stash.held.map((message) => (
        <StashRow key={message.id} message={message} now={now} stash={stash} />
      ))}
    </ul>
  );
}

/** What did not work in the last step. */
function useProblem({ problem, held, block }: StashMenuState): string | undefined {
  const { t } = useTranslation();
  const locale = useLocale();
  // With words in the box, the menu says already that the list is full.
  if (problem === "undo" && held.length >= STASH_MOST && block !== "full")
    return t("composer.stash.full", { total: count(STASH_MOST, locale) });
  if (problem === "read") return t("composer.stash.readFailed");
  if (problem === "put") return t("composer.stash.putFailed");
  if (problem === "drop") return t("composer.stash.dropFailed");
  if (problem === "undo") return t("composer.stash.undoFailed");
  return problem === "fields" ? t("composer.stash.fieldsLeft") : undefined;
}

/** Offers to put back what was just deleted, and says when it is back. */
function DeletedLine({ stash }: { readonly stash: StashMenuState }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const total = stash.deleted.length;
  const words = () => {
    if (total > 1) return t("composer.stash.droppedMany", { total: count(total, locale) });
    if (total === 1) return t("composer.stash.dropped");
    return stash.said === "back" ? t("composer.stash.back") : null;
  };
  // The region is there before its words, so a screen reader says them when they come.
  return (
    <div className={total > 0 ? "flex items-center gap-2 px-2 text-small last:pb-2" : "sr-only"}>
      <span role="status">{words()}</span>
      {total > 0 ? (
        <Button
          size="small"
          data-part="undo-drop"
          title={withShortcut(t, t("composer.stash.undo"), UNDO)}
          onClick={() => void stash.undo()}
        >
          {t("composer.stash.undo")}
        </Button>
      ) : null}
    </div>
  );
}

function StashMenu({ stash }: { readonly stash: StashMenuState }) {
  const { t } = useTranslation();
  const why = useWhy(stash);
  const problem = useProblem(stash);
  const shortcut = useShortcut(STASH);
  // The line after the button is in the page before its words are, so `last:` never matches.
  const last = why === undefined && stash.held.length + stash.deleted.length === 0;
  return (
    <>
      <div className="flex flex-col gap-1 px-2 pt-1">
        <Popover.Title className="text-body font-medium">{t("composer.stash.title")}</Popover.Title>
        {stash.held.length === 0 ? null : (
          <p className="text-small text-ink-muted">{t("composer.stash.about")}</p>
        )}
      </div>
      {problem === undefined ? null : stash.problem === "read" ? (
        <ReadFailed
          small
          words={problem}
          again={stash.readAgain}
          className={`px-2 ${stash.written ? "" : "pb-2"}`}
        />
      ) : (
        <p role="alert" className="px-2 text-small text-danger">
          {problem}
        </p>
      )}
      {stash.written ? (
        <Button
          icon={StickyNote}
          size="small"
          className={`mx-2 self-start ${last ? "mb-2" : ""}`}
          disabled={stash.block !== undefined}
          onClick={() => void stash.put()}
        >
          {t("composer.stash.put")}
          <kbd className="font-sans text-ink-muted">{shortcut}</kbd>
        </Button>
      ) : null}
      {why === undefined ? null : (
        <p data-part="stash-why" className="px-2 pb-1 text-small text-ink-muted">
          {why}
        </p>
      )}
      <DeletedLine stash={stash} />
      <StashList stash={stash} />
    </>
  );
}

/** Up and Down go between the rows and around, as in T3 Code's list, and mod+Z puts back. */
function menuKey(event: KeyboardEvent<HTMLElement>, stash: StashMenuState): void {
  const { key, nativeEvent } = event;
  if (nativeEvent.isComposing) return;
  if (pressedChord(nativeEvent, onMac(), UNDO) && stash.deleted.length > 0) {
    event.preventDefault();
    if (!nativeEvent.repeat) void stash.undo();
    return;
  }
  if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
  if (key !== "ArrowDown" && key !== "ArrowUp") return;
  const rows = [...event.currentTarget.querySelectorAll("li")];
  if (rows.length === 0) return;
  event.preventDefault();
  const at = rows.findIndex((row) => row.contains(document.activeElement));
  const from = at < 0 && key === "ArrowUp" ? 0 : at;
  const next = rows[(from + (key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length];
  // A row whose words cannot go back into the box now still has its bin.
  next?.querySelector<HTMLElement>("button:enabled")?.focus();
}

function StashPopup({ stash, trigger }: TriggerProps) {
  const { hold, release } = useInertBehind();
  const attach = useCallback((shown: HTMLDivElement | null) => hold(shown), [hold]);
  return (
    <Popover.Portal container={document.body}>
      <Popover.Positioner
        // The browser's view covers what lies under it, so the menu keeps to the box's width.
        // A question card's form keeps a draft too, so the box is the one the button stands in.
        anchor={() => trigger.current?.closest("form") ?? null}
        side="top"
        align="start"
        collisionAvoidance={{ align: "shift", fallbackAxisSide: "none" }}
        className="z-60"
      >
        <Popover.Popup
          ref={attach}
          data-part="stash-menu"
          onKeyDown={(event) => menuKey(event, stash)}
          finalFocus={() => {
            release();
            return !stash.toBox();
          }}
          className="mb-1 flex max-h-(--available-height) w-(--anchor-width) flex-col gap-2 overflow-hidden rounded-card border border-line bg-raised p-2 text-ink shadow-menu outline-none"
        >
          <StashMenu stash={stash} />
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  );
}

function OwnStash({ application }: { readonly application: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const stash = useStash(application);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <Popover.Root open={stash.open} onOpenChange={stash.onOpenChange}>
      <StashTrigger stash={stash} trigger={trigger} />
      {/* The region is there before its words, so a screen reader says them when they come. */}
      <span role="status" className="sr-only">
        {stash.said === "kept"
          ? t("composer.stash.said", { total: count(stash.held.length, locale) })
          : null}
      </span>
      <StashPopup stash={stash} trigger={trigger} />
    </Popover.Root>
  );
}

/** Nothing while the box holds a queued message to change, which has a place of its own. */
export function StashControl({ application }: { readonly application: string }) {
  const owner = useContext(DraftOwnerContext);
  return owner === application ? <OwnStash key={application} application={application} /> : null;
}
