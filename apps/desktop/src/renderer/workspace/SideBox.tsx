// Where the person writes to the side chat: a box of words alone, with "@" for the model that answers
// one question. While a question is at work its button is Stop until the person writes the next one.
import { IconButton, inputDirection } from "@applycalm/ui";
import { ArrowUp, LoaderCircle, Square } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, use, useRef } from "react";
import { useTranslation } from "react-i18next";
import { type PickedAgent, MESSAGE_MAX } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import { setupNamed } from "../../shared/setups.ts";
import { ChoicesContext } from "../choices.ts";
import { onMac } from "../shortcuts.ts";
import { AgentName } from "./AgentName.tsx";
import { type BoxDraft, boxes } from "./box-draft.ts";
import { asked, LANDED } from "./ComposerButtons.tsx";
import { BOX, BOX_AT_REST, FIELD, FILLED, FOOT } from "./composer-look.ts";
import { buttonsOf, enterInField, slipped } from "./composer-send.ts";
import { erasesBefore } from "./field-start.ts";
import { handFocus, justHanded } from "./handed-focus.ts";
import { useKept } from "./kept.ts";
import { wordsOf } from "./live-agent.ts";
import { AskedModelNote, ModelMenu } from "./ModelMenu.tsx";
import { settingsModels } from "./settings-models.ts";
import { askSide, SIDE_FIELD, sideBox } from "./side-box.ts";
import { useMenuField } from "./use-composer-menu.ts";
import { useModelMenu } from "./use-model-menu.ts";
import { useOffReason } from "./use-off-reason.ts";
import { useStopPhase } from "./use-stop-phase.ts";

/** What says where the question goes: the line under the box, or the notice of a named model. */
const OWN_NOTE = "side-note";
const MODEL_NOTE = "side-model-note";

interface SideBoxProps {
  readonly application: string;
  /** The application's own agent, which answers unless the person names a model. */
  readonly agent: PickedAgent;
  readonly settings: Settings;
  /** The question at work. */
  readonly working: number | undefined;
  /** The last read of the side chat failed, so one can be at work that is not known here. */
  readonly unread: boolean;
}

/** Why the last question was not asked, over the box that still holds it. */
function NotAsked({ unsent, asks }: Pick<BoxDraft, "unsent" | "asks">) {
  const { t } = useTranslation();
  const says = () => {
    if (unsent === "sideBusy") return t("side.busy");
    if (unsent === "sideDeleting") return t("side.beingDeleted");
    if (unsent !== "helperChanged") return t("side.notAsked");
    return asks === undefined ? t("side.agentChanged") : t("composer.helperChanged");
  };
  // The region is there before its words, so a screen reader says them when they come.
  return (
    <p role="alert" className={unsent ? "text-small text-danger" : "sr-only"}>
      {unsent ? says() : null}
    </p>
  );
}

interface SideButtonsProps extends Pick<SideBoxProps, "application" | "working"> {
  readonly text: string;
  readonly sending: boolean;
}

/** A pressed Stop of the question at work, and whether it takes a press. */
function useStopSide({ application, working }: Pick<SideBoxProps, "application" | "working">) {
  const run = working === undefined ? undefined : String(working);
  const { phase, press } = useStopPhase(run, working !== undefined);
  const stop = (event: MouseEvent) => {
    if (working === undefined) return;
    const fail = press(event.detail > 0);
    // The button goes off under the keys, so they go on in the field.
    handFocus(SIDE_FIELD);
    void asked(window.applycalm.stopSideChat({ application, question: working }), fail);
  };
  return { phase, stop };
}

/**
 * The button at the end of the box, by the message box's rule (ComposerButtons.tsx): Stop alone
 * while a question is at work and nothing is written, and else Send, off until its answer is there.
 */
function SideButtons({ application, working, text, sending }: SideButtonsProps) {
  const { t } = useTranslation();
  const { phase, stop } = useStopSide({ application, working });
  // Each button comes where the other was, so the second press of a double press is on neither.
  const began = useRef<"submit" | "stop" | undefined>(undefined);
  const { length } = text.trim();
  const busy = working !== undefined;
  const long = useOffReason(length > MESSAGE_MAX ? "long" : undefined, MESSAGE_MAX);
  const buttons = buttonsOf({ working: busy, written: length > 0, phase });
  const off = buttons.stop === "off";
  return (
    <div className={`${FOOT} justify-end ${phase === "landed" ? LANDED : ""}`}>
      {buttons.submit === undefined ? null : (
        <IconButton
          type="submit"
          icon={sending ? LoaderCircle : ArrowUp}
          turning={sending}
          name={t("side.send")}
          title={busy ? t("side.busy") : (long ?? t("side.send"))}
          kind="main"
          shape="round"
          disabled={busy || sending || length === 0 || length > MESSAGE_MAX}
          onClick={(event) => {
            if (event.detail > 1 && began.current === "stop") event.preventDefault();
            else began.current = "submit";
          }}
        />
      )}
      {buttons.stop === undefined ? null : (
        <IconButton
          icon={Square}
          name={off ? t("composer.stopping") : t("side.stop")}
          kind="danger"
          shape="round"
          disabled={off}
          className={FILLED}
          onClick={(event) => {
            if (slipped(event.detail, began.current)) return;
            began.current = "stop";
            stop(event);
          }}
        />
      )}
    </div>
  );
}

/** The application's agent, which answers unless the box names another model. */
function Answers({ agent, settings }: SideBoxProps) {
  const { t } = useTranslation();
  const name = setupNamed(settings, agent.account)?.name ?? null;
  return (
    <div className="flex min-w-0 gap-2">
      <span className="shrink-0">{t("side.agent")}</span>
      <span className="flex min-w-0 text-ink">
        {agent.removed ? (
          <span className="truncate">{t("composer.removedAccount")}</span>
        ) : (
          <AgentName picker agent={wordsOf({ ...agent, accountName: name })} />
        )}
      </span>
    </div>
  );
}

function useSideBox({ application, agent, settings, working }: SideBoxProps) {
  const [box, change] = useKept(boxes, sideBox(application));
  const { text, asks, sending = false } = box;
  const field = useRef<HTMLTextAreaElement>(null);
  const { sendKey } = use(ChoicesContext);
  const place = useMenuField(text);
  const side = { application, agent, ask: window.applycalm.askSideChat };
  const asking = sending ? undefined : { models: settingsModels(agent, settings) };
  const models = useModelMenu({ box, change, field, asking, mentioning: undefined }, place);
  // A question at work keeps the words written meanwhile in the box, which says so.
  const send = () => {
    if (working === undefined) void askSide(side);
    else if (text.trim() !== "") change((now) => ({ ...now, unsent: "sideBusy" }));
  };
  const removeModel = () => {
    change((now) => ({ ...now, asks: undefined }));
    field.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const { key, shiftKey, altKey, metaKey, ctrlKey, repeat, keyCode, nativeEvent } = event;
    if (key === "Enter" && justHanded()) return event.preventDefault();
    if (models.takesKey(event)) return undefined;
    const { isComposing } = nativeEvent;
    const press = { key, shiftKey, altKey, metaKey, ctrlKey, repeat, isComposing, keyCode };
    const { does } = enterInField(press, { sendKey, text, working: false }, onMac());
    if (does !== "leave") event.preventDefault();
    if (does === "send") send();
    if (erasesBefore(event) && asks !== undefined && !sending) removeModel();
    return undefined;
  };
  return { box, change, field, place, models, send, removeModel, onKeyDown };
}

export function SideBox(props: SideBoxProps) {
  const { application, working, unread } = props;
  const { t } = useTranslation();
  const { box, change, field, place, models, send, removeModel, onKeyDown } = useSideBox(props);
  const { text, asks, sending = false } = box;
  // "Wait for it" is over with the answer.
  const waited = box.unsent === "sideBusy" && working === undefined && !unread;
  const unsent = waited ? false : box.unsent;
  return (
    <div data-part="side-box" className="mx-4 mb-3 flex flex-col gap-2">
      <NotAsked {...{ unsent, asks }} />
      <AskedModelNote model={asks} held={sending} onRemove={removeModel} noticeId={MODEL_NOTE} />
      <div className="relative">
        <ModelMenu menu={models} />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send();
          }}
          className={`${BOX} ${BOX_AT_REST}`}
        >
          <label htmlFor={SIDE_FIELD} className="sr-only">
            {t("side.label")}
          </label>
          <textarea
            {...place.events}
            {...models.field}
            ref={field}
            id={SIDE_FIELD}
            aria-describedby={asks === undefined ? OWN_NOTE : MODEL_NOTE}
            aria-autocomplete="list"
            aria-haspopup="listbox"
            dir={inputDirection(text)}
            placeholder={t("side.placeholder")}
            value={text}
            readOnly={sending}
            onChange={(event) => {
              const { value } = event.target;
              place.onChange(event);
              change((now) => ({ ...now, text: value }));
            }}
            onKeyDown={onKeyDown}
            className={`${FIELD} max-h-52`}
          />
          <SideButtons {...{ application, working, text, sending }} />
        </form>
      </div>
      {asks === undefined ? (
        <div className="flex flex-col gap-1 text-small text-ink-muted">
          <Answers {...props} />
          <p id={OWN_NOTE}>{t("side.toProvider")}</p>
        </div>
      ) : null}
    </div>
  );
}
