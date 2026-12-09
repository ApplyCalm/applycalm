import { ArrowUp, ListPlus, Square } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "@applycalm/ui";
import { AttachButton, PictureStrip, RefusedNote } from "./ComposerPictures.tsx";
import { COMPOSER_FIELD, enterDoes, sendStateOf } from "./composer-send.ts";
import { type Send, useComposerSend } from "./use-composer-send.ts";
import { usePictureDraft } from "./use-picture-draft.ts";
import { usePictureIntake } from "./use-picture-intake.ts";

/**
 * Where the person writes to the agent, built as T3 Code's composer is: a card whose field grows
 * with its lines, over a foot that ends with the agent picker and a round send button. While the
 * agent works, the button reads Stop. A line under the box says that what is written goes to the
 * AI provider (owner, 2026-12-07). With `attach`, the box takes pictures by its paperclip, a paste
 * and a drop, and shows them over the field until they go with the message.
 */
interface ComposerProps {
  readonly working: boolean;
  /** What the empty box asks for, when it is not a message to the agent at work. */
  readonly placeholder?: string;
  /** Send is off, while no agent is there to read the message. */
  readonly off?: boolean;
  /** Sends the text written, which `canSend` allows, with the pictures attached to it. */
  readonly onSend?: Send;
  readonly canSend?: (text: string) => boolean;
  /** The box takes pictures: "early" while the application takes none yet, and the box says so. */
  readonly attach?: "on" | "early";
  /** The person's Stop, while the agent works. */
  readonly onStop?: () => void;
  /** Controls of the box's foot before its button, such as the agent picker. */
  readonly tools?: ReactNode;
}

interface SendButtonsProps {
  readonly working: boolean;
  readonly ready: boolean;
  readonly sendOff: boolean;
  readonly onStop: (() => void) | undefined;
}

function SendButtons({ working, ready, sendOff, onStop }: SendButtonsProps) {
  const { t } = useTranslation();
  if (!working)
    return (
      <IconButton
        type="submit"
        icon={ArrowUp}
        name={t("composer.send")}
        kind="main"
        shape="round"
        disabled={sendOff}
      />
    );
  return (
    <>
      {ready ? (
        <IconButton
          type="submit"
          icon={ListPlus}
          name={t("composer.queue")}
          kind="main"
          shape="round"
        />
      ) : null}
      <IconButton
        icon={Square}
        name={t("composer.stop")}
        kind="danger"
        shape="round"
        onClick={onStop}
      />
    </>
  );
}

// Enter sends, and with Shift it starts a new line, as in T3 Code. A held Enter writes no line
// into the box the first press emptied.
function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>): void {
  const { key, shiftKey, altKey, repeat, keyCode } = event;
  const { isComposing } = event.nativeEvent;
  const does = enterDoes({ key, shiftKey, altKey, repeat, isComposing, keyCode });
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
  "field-sizing-content max-h-52 min-h-16 min-w-0 resize-none bg-transparent px-4 pt-3 pb-2 text-body outline-none placeholder:text-ink-muted";

/** The box's pictures: the draft, how pictures reach it, and the words the empty field shows. */
function usePictures(attach: ComposerProps["attach"]) {
  const { t } = useTranslation();
  const draft = usePictureDraft(attach === "early");
  const intake = usePictureIntake(draft);
  const takes = attach !== undefined;
  return {
    draft,
    takes,
    remove: (key: string) => {
      draft.remove(key);
      document.getElementById(COMPOSER_FIELD)?.focus();
    },
    over: takes && intake.over,
    drop: takes ? intake.drop : {},
    onPaste: takes ? intake.onPaste : undefined,
    // A message with pictures needs words, and the empty field says so.
    asks: draft.pictures.length > 0 ? t("composer.placeholderPictures") : undefined,
  };
}

export function Composer(props: ComposerProps) {
  const { working, placeholder, off = false, onSend, canSend, onStop, tools, attach } = props;
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const { draft, takes, remove, over, drop, onPaste, asks } = usePictures(attach);
  const { busy, submit } = useComposerSend({ send: onSend, draft, setText });
  const sends = onSend !== undefined;
  const { ready, sendOff } = sendStateOf(
    { off: off || busy || draft.reading, sends, canSend },
    text,
  );
  return (
    <div {...drop} className="mx-4 mb-3 flex flex-col gap-2">
      {/* The pictures stand over the box, not in it as T3 Code's do: the design review reads a box
          that holds more than its field and buttons as a panel, whose field needs its own edge. */}
      <PictureStrip pictures={draft.pictures} onRemove={remove} />
      {takes ? <RefusedNote refused={draft.refused} /> : null}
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
          id={COMPOSER_FIELD}
          dir="auto"
          aria-describedby="composer-note"
          placeholder={asks ?? placeholder ?? t("composer.placeholder")}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={sendOnEnter}
          onPaste={onPaste}
          className={FIELD}
        />
        <div className="flex items-center gap-2 px-2 pb-2">
          {takes ? (
            <AttachButton
              early={attach === "early"}
              onEarly={() => draft.refuse({ reason: "early" })}
              onFiles={(files) => void draft.add(files)}
            />
          ) : null}
          <div className="ms-auto flex min-w-0 justify-end">{tools}</div>
          <SendButtons working={working} ready={ready} sendOff={sendOff} onStop={onStop} />
        </div>
      </form>
      {/* The box keeps whatever the person types, and every later turn sends it to the provider. */}
      <p id="composer-note" className="text-small text-ink-muted">
        {takes ? t("composer.toProviderWithPictures") : t("composer.toProvider")}
      </p>
    </div>
  );
}
