import { ArrowUp, ListPlus, LoaderCircle, Square } from "lucide-react";
import { type MouseEvent, useRef } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "@applycalm/ui";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import { buttonsOf, type OffReason, slipped } from "./composer-send.ts";
import { useStopPhase } from "./use-stop-phase.ts";

export interface ComposerButtonsProps {
  readonly working: boolean;
  /** The run on screen, which a pressed Stop belongs to. */
  readonly run: string | undefined;
  /** The box holds something to send. */
  readonly written: boolean;
  readonly sendOff: boolean;
  /** A message is on its way. */
  readonly busy: boolean;
  readonly why: OffReason | undefined;
  /** The most characters a message holds, which the reason for a long one names. */
  readonly max: number | undefined;
  readonly onStop: (() => Promise<void>) | undefined;
}

/** Why the send button is off, in the person's words. Each reason has a key of its own. */
function useReason(why: OffReason | undefined, max: number | undefined): string | undefined {
  const { t } = useTranslation();
  const locale = useLocale();
  if (why === "loading") return t("composer.off.loading");
  if (why === "unavailable") return t("composer.off.unavailable");
  if (why === "sending") return t("composer.sending");
  if (why === "reading") return t("composer.off.reading");
  if (why === "interrupted") return t("composer.off.interrupted");
  if (why === "locked") return t("composer.off.locked");
  if (why === "long" && max !== undefined)
    return t("composer.off.long", { max: count(max, locale) });
  return why === "words" ? t("composer.placeholderPictures") : undefined;
}

/** A stop that failed gives its button back, and the failure rises as every failed call's does. */
async function asked(stop: Promise<void>, fail: () => void): Promise<void> {
  try {
    await stop;
  } catch (error) {
    fail();
    throw error;
  }
}

/**
 * The buttons at the end of the box's foot, as T3 Code's ComposerPrimaryActions shows them: Stop
 * while the agent works and the box is empty, and the button that sends or queues what is written.
 * A button keeps its name, and its hover text says what it waits for or why it is off.
 */
export function ComposerButtons(props: ComposerButtonsProps) {
  const { working, run, written, sendOff, busy, onStop } = props;
  const { t } = useTranslation();
  const { phase, press, fail } = useStopPhase(run, working);
  const reason = useReason(props.why, props.max);
  // Stop stands where the queue button was, so the second press of a double press lands on it.
  const began = useRef<"submit" | "stop" | undefined>(undefined);
  const stopNow = (event: MouseEvent) => {
    if (onStop === undefined || slipped(event.detail, began.current)) return;
    began.current = "stop";
    press();
    void asked(onStop(), fail);
  };
  const { submit, stop } = buttonsOf({ working, written, phase });
  const name = submit === "queue" ? t("composer.queue") : t("composer.send");
  const icon = submit === "queue" ? ListPlus : ArrowUp;
  const stopSays = stop === "off" ? t("composer.stopping") : t("composer.stop");
  return (
    <>
      {submit === undefined ? null : (
        <IconButton
          type="submit"
          icon={busy ? LoaderCircle : icon}
          turning={busy}
          name={name}
          title={sendOff ? (reason ?? name) : name}
          kind="main"
          shape="round"
          disabled={sendOff}
          onClick={() => {
            began.current = "submit";
          }}
        />
      )}
      {stop === undefined ? null : (
        <IconButton
          icon={Square}
          name={t("composer.stop")}
          title={stopSays}
          kind="danger"
          shape="round"
          disabled={stop === "off"}
          onClick={stopNow}
        />
      )}
    </>
  );
}
