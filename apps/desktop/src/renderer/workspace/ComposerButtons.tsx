import { ArrowUp, Check, CornerUpRight, ListPlus, LoaderCircle, Square } from "lucide-react";
import { type MouseEvent, type ReactNode, useLayoutEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, IconButton } from "@applycalm/ui";
import { heldLabel, onMac } from "../shortcuts.ts";
import { FILLED, FOOT } from "./composer-look.ts";
import { asksOther, buttonsOf, type OffReason, slipped } from "./composer-send.ts";
import { handFocus } from "./handed-focus.ts";
import { forceOf } from "./stop-phase.ts";
import { useOffReason } from "./use-off-reason.ts";
import { useStopPhase } from "./use-stop-phase.ts";

export interface ComposerButtonsProps {
  /** The controls before the buttons. */
  readonly children: ReactNode;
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
  /** The run was told to stop, and has not ended. */
  readonly stopping: boolean;
  /** What is written changes a queued message. */
  readonly editing: boolean;
  /** A press sends what is written into the turn at work, unless it asks for the queue. */
  readonly steers: boolean;
  /** The turn at work takes what is written, so a press can ask for the other of the two ways. */
  readonly bothWays: boolean;
  /** The message names a model, so it asks a helper on it. */
  readonly asks: boolean;
  /** Cmd or Ctrl with Enter sends, so the key that asks for the other way takes Shift too. */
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

/** What the button shows on hover while the turn at work takes the message: both ways, as T3 Code's. */
function useBothWays({ steers, modSends: shift }: ComposerButtonsProps): string {
  const { t } = useTranslation();
  const [mac, words] = [onMac(), { ctrl: t("frame.keyCtrl"), shift: t("frame.keyShift") }];
  const enter = heldLabel({ key: t("settings.shortcuts.enter"), mod: true, shift }, mac, words);
  const keys = { mod: inOrder(mac ? "⌘" : words.ctrl), enter };
  return steers ? t("composer.bothWays", keys) : t("composer.bothWaysQueue", keys);
}

/** A stop that failed gives its button back, and the failure rises as every failed call's does. */
export async function asked(stop: Promise<void>, fail: () => void): Promise<void> {
  try {
    await stop;
  } catch (error) {
    fail();
    throw error;
  }
}

/**
 * A button that hands the focus it has to the box's field as it goes or goes off, and never to its
 * successor. A focused button that goes off would lose the keys to the page.
 */
function useHandsFocus(off: boolean) {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (off && button.current === document.activeElement) handFocus();
  }, [off]);
  useLayoutEffect(() => {
    const here = button.current;
    return () => {
      if (here !== null && here === document.activeElement) handFocus();
    };
  }, []);
  return button;
}

interface StopButtonProps {
  readonly off: boolean;
  readonly onPress: (event: MouseEvent) => void;
}

function StopButton({ off, onPress }: StopButtonProps) {
  const { t } = useTranslation();
  const button = useHandsFocus(off);
  return (
    <IconButton
      ref={button}
      icon={Square}
      name={off ? t("composer.stopping") : t("composer.stop")}
      kind="danger"
      shape="round"
      disabled={off}
      className={FILLED}
      onClick={onPress}
    />
  );
}

/**
 * Force stop, in the place of a Stop the agent has not answered. It shows its name, as it does more.
 * Its words stay while it is off, as longer ones would cut the agent's name in a small window.
 */
function ForceStopButton({ off, onPress }: StopButtonProps) {
  const { t } = useTranslation();
  const button = useHandsFocus(off);
  const name = off ? t("composer.forceStopping") : t("composer.forceStop");
  return (
    <Button
      ref={button}
      aria-label={name}
      title={name}
      size="small"
      kind="danger"
      icon={Square}
      disabled={off}
      className={`${FILLED} disabled:bg-sunken disabled:text-ink-muted`}
      onClick={onPress}
    >
      {t("composer.forceStop")}
    </Button>
  );
}

// Another control slides to where a clicked stop was, so the pointer meets none as it lands.
export const LANDED = "pointer-events-none";

/**
 * The box's foot: the controls it is given, and at its end the buttons, as T3 Code's
 * ComposerPrimaryActions shows them. Stop stands while the agent works and the box is empty, and
 * else the button that sends or queues what is written. A button's hover text says what it waits
 * for or why it is off.
 */
export function ComposerButtons(props: ComposerButtonsProps) {
  const { working, run, written, sendOff, busy, onStop, editing, steers, asks } = props;
  const { ignoresStop, stopping } = props;
  const { t } = useTranslation();
  // Force stop is a press of its own, which the wait of the Stop before it does not hold.
  const { phase, press } = useStopPhase(ignoresStop ? forceOf(run) : run, working);
  const reason = useOffReason(props.why, props.max);
  // Stop stands where the queue button was, so the second press of a double press lands on it.
  const began = useRef<"submit" | "stop" | undefined>(undefined);
  const stopNow = (event: MouseEvent) => {
    if (onStop === undefined || slipped(event.detail, began.current, ignoresStop)) return;
    began.current = "stop";
    const fail = press(event.detail > 0);
    // The button goes off under the keys, so they go on in the field.
    if (event.detail === 0) handFocus();
    void asked(onStop(), fail);
  };
  const holds = { working, written, phase, editing, steers, asks, ignoresStop, stopping };
  const { submit, stop } = buttonsOf(holds);
  const bothWays = useBothWays(props);
  const names = {
    send: t("composer.send"),
    ask: t("composer.ask"),
    steer: t("composer.steer"),
    queue: t("composer.queue"),
    update: t("composer.update"),
  };
  const name = names[submit ?? "send"];
  const icon = ICONS[submit ?? "send"];
  const chooses = submit === "steer" || (submit === "queue" && props.bothWays);
  const says = chooses ? bothWays : name;
  const Stopper = ignoresStop ? ForceStopButton : StopButton;
  return (
    <div className={phase === "landed" ? `${FOOT} ${LANDED}` : FOOT}>
      {props.children}
      {submit === undefined ? null : (
        <IconButton
          type="submit"
          icon={busy ? LoaderCircle : icon}
          turning={busy}
          name={name}
          pointing={submit === "steer"}
          title={sendOff ? (reason ?? name) : says}
          kind={written ? "main" : "outlined"}
          shape="round"
          disabled={sendOff}
          onClick={(event) => {
            began.current = "submit";
            props.onOther(asksOther(event, onMac()));
          }}
        />
      )}
      {stop === undefined ? null : <Stopper off={stop === "off"} onPress={stopNow} />}
    </div>
  );
}
