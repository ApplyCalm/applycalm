import { ArrowUp, Check, CornerUpRight, ListPlus, LoaderCircle, Square } from "lucide-react";
import { type MouseEvent, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, IconButton } from "@applycalm/ui";
import { heldLabel, onMac } from "../shortcuts.ts";
import { asksOther, buttonsOf, type OffReason, slipped } from "./composer-send.ts";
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
  /** The agent has not answered Stop, so a press now ends its program. */
  readonly ignoresStop: boolean;
  /** What is written changes a queued message. */
  readonly editing: boolean;
  /** The turn at work takes what is written now, unless a press on the button asks for the queue. */
  readonly steers: boolean;
  /** The message names a model, so it asks a helper on it. */
  readonly asks: boolean;
  /** Cmd or Ctrl with Enter sends, so the key that asks for the queue takes Shift too. */
  readonly modSends: boolean;
  /** Hears each press on the button before it submits, with whether it asks for the other way. */
  readonly onOther: (other: boolean) => void;
}

const ICONS = {
  steer: CornerUpRight,
  send: ArrowUp,
  ask: ArrowUp,
  queue: ListPlus,
  update: Check,
} as const;

/** The keys keep their order in a line that reads right to left. */
const inOrder = (keys: string) => `\u2066${keys}\u2069`;

/** What the button that sends into the turn at work shows on hover: both ways, as T3 Code's does. */
function useBothWays(shift: boolean): string {
  const { t } = useTranslation();
  const [mac, words] = [onMac(), { ctrl: t("frame.keyCtrl"), shift: t("frame.keyShift") }];
  const enter = heldLabel({ key: t("settings.shortcuts.enter"), mod: true, shift }, mac, words);
  return t("composer.bothWays", { mod: inOrder(mac ? "⌘" : words.ctrl), enter });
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

interface StopButtonProps {
  readonly off: boolean;
  /** The agent has not answered Stop, so this is Force stop. */
  readonly forces: boolean;
  readonly onPress: (event: MouseEvent) => void;
}

/** Stop, or Force stop in its place, which shows its name, as it does more than Stop. */
function StopButton({ off, forces, onPress }: StopButtonProps) {
  const { t } = useTranslation();
  if (forces)
    return (
      <Button
        size="small"
        kind="danger"
        icon={Square}
        disabled={off}
        className="disabled:bg-sunken disabled:text-ink-muted"
        onClick={onPress}
      >
        {off ? t("composer.forceStopping") : t("composer.forceStop")}
      </Button>
    );
  return (
    <IconButton
      icon={Square}
      name={t("composer.stop")}
      title={off ? t("composer.stopping") : t("composer.stop")}
      kind="danger"
      shape="round"
      disabled={off}
      onClick={onPress}
    />
  );
}

/**
 * The buttons at the end of the box's foot, as T3 Code's ComposerPrimaryActions shows them: Stop
 * while the agent works and the box is empty, and the button that sends or queues what is written.
 * A button keeps its name, and its hover text says what it waits for or why it is off.
 */
export function ComposerButtons(props: ComposerButtonsProps) {
  const { working, run, written, sendOff, busy, onStop, editing, steers, asks } = props;
  const { ignoresStop } = props;
  const { t } = useTranslation();
  // Force stop is a press of its own, which the wait of the Stop before it does not hold.
  const { phase, press, fail } = useStopPhase(ignoresStop ? `${run}/force` : run, working);
  const reason = useOffReason(props.why, props.max);
  // Stop stands where the queue button was, so the second press of a double press lands on it.
  const began = useRef<"submit" | "stop" | undefined>(undefined);
  const stopNow = (event: MouseEvent) => {
    if (onStop === undefined || slipped(event.detail, began.current, ignoresStop)) return;
    began.current = "stop";
    press();
    void asked(onStop(), fail);
  };
  const holds = { working, written, phase, editing, steers, asks, ignoresStop };
  const { submit, stop } = buttonsOf(holds);
  const bothWays = useBothWays(props.modSends);
  const names = {
    send: t("composer.send"),
    ask: t("composer.ask"),
    steer: t("composer.steer"),
    queue: t("composer.queue"),
    update: t("composer.update"),
  };
  const name = names[submit ?? "send"];
  const icon = ICONS[submit ?? "send"];
  const says = submit === "steer" ? bothWays : name;
  return (
    <>
      {submit === undefined ? null : (
        <IconButton
          type="submit"
          icon={busy ? LoaderCircle : icon}
          turning={busy}
          name={name}
          pointing={submit === "steer"}
          title={sendOff ? (reason ?? name) : says}
          kind="main"
          shape="round"
          disabled={sendOff}
          onClick={(event) => {
            began.current = "submit";
            props.onOther(asksOther(event, onMac()));
          }}
        />
      )}
      {stop === undefined ? null : (
        <StopButton off={stop === "off"} forces={ignoresStop} onPress={stopNow} />
      )}
    </>
  );
}
