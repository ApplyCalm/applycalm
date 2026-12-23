import { ArrowUp, Check, ListPlus, LoaderCircle, Square } from "lucide-react";
import { type MouseEvent, useRef } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "@applycalm/ui";
import { buttonsOf, type OffReason, slipped } from "./composer-send.ts";
import { useOffReason } from "./use-off-reason.ts";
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
  /** What is written changes a queued message. */
  readonly editing: boolean;
}

const ICONS = { send: ArrowUp, queue: ListPlus, update: Check } as const;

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
  const { working, run, written, sendOff, busy, onStop, editing } = props;
  const { t } = useTranslation();
  const { phase, press, fail } = useStopPhase(run, working);
  const reason = useOffReason(props.why, props.max);
  // Stop stands where the queue button was, so the second press of a double press lands on it.
  const began = useRef<"submit" | "stop" | undefined>(undefined);
  const stopNow = (event: MouseEvent) => {
    if (onStop === undefined || slipped(event.detail, began.current)) return;
    began.current = "stop";
    press();
    void asked(onStop(), fail);
  };
  const { submit, stop } = buttonsOf({ working, written, phase, editing });
  const names = {
    send: t("composer.send"),
    queue: t("composer.queue"),
    update: t("composer.update"),
  };
  const name = names[submit ?? "send"];
  const icon = ICONS[submit ?? "send"];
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
