// Where the person writes to the side chat: a box of words alone, with "@" for the model that answers
// one question. While a question is at work its button is Stop, which leaves the application's agent.
import { IconButton, inputDirection } from "@applycalm/ui";
import { ArrowUp, LoaderCircle, Square } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, use, useRef } from "react";
import { useTranslation } from "react-i18next";
import { type Agent, MESSAGE_MAX } from "../../shared/job.ts";
import type { Settings } from "../../shared/settings.ts";
import { ChoicesContext } from "../choices.ts";
import { onMac } from "../shortcuts.ts";
import { AgentName } from "./AgentName.tsx";
import { type BoxDraft, boxes } from "./box-draft.ts";
import { asked } from "./ComposerButtons.tsx";
import { BOX, BOX_AT_REST, FIELD, FILLED, FOOT } from "./composer-look.ts";
import { enterInField } from "./composer-send.ts";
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

interface SideBoxProps {
  readonly application: string;
  /** The application's own agent, which answers unless the person names a model. */
  readonly agent: Agent;
  readonly settings: Settings;
  /** The question at work. */
  readonly working: number | undefined;
}

/** Why the last question was not asked, over the box that still holds it. */
function NotAsked({ unsent, asks }: Pick<BoxDraft, "unsent" | "asks">) {
  const { t } = useTranslation();
  const says = () => {
    if (unsent === "sideBusy") return t("side.busy");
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

function StopSide({ application, question }: { application: string; question: number }) {
  const { t } = useTranslation();
  const { phase, press, fail } = useStopPhase(String(question), true);
  const off = phase === "pending";
  const stop = (event: MouseEvent) => {
    press(event.detail > 0);
    // The button goes off under the keys, so they go on in the field.
    handFocus(SIDE_FIELD);
    void asked(window.applycalm.stopSideChat(application), fail);
  };
  return (
    <IconButton
      icon={Square}
      name={off ? t("composer.stopping") : t("side.stop")}
      kind="danger"
      shape="round"
      disabled={off}
      className={FILLED}
      onClick={stop}
    />
  );
}

/** Send, off while the box holds nothing to ask, which its hover text explains for a long one. */
function SendSide({ text, sending }: { readonly text: string; readonly sending: boolean }) {
  const { t } = useTranslation();
  const { length } = text.trim();
  const long = useOffReason(length > MESSAGE_MAX ? "long" : undefined, MESSAGE_MAX);
  return (
    <IconButton
      type="submit"
      icon={sending ? LoaderCircle : ArrowUp}
      turning={sending}
      name={t("side.send")}
      title={long ?? t("side.send")}
      kind="main"
      shape="round"
      disabled={sending || length === 0 || length > MESSAGE_MAX}
    />
  );
}

/** The application's agent, which answers unless the box names another model. */
function Answers({ agent, settings }: SideBoxProps) {
  const { t } = useTranslation();
  const account = settings.codexAccounts?.find(({ id }) => id === agent.account);
  return (
    <div className="flex min-w-0 gap-2">
      <span className="shrink-0">{t("side.agent")}</span>
      <span className="flex min-w-0 text-ink">
        <AgentName picker agent={wordsOf({ ...agent, accountName: account?.name ?? null })} />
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
  // A question at work keeps the words written meanwhile in the box.
  const send = () => (working === undefined ? void askSide(side) : undefined);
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
    const { selectionStart, selectionEnd } = event.currentTarget;
    const atStart = selectionStart === 0 && selectionEnd === 0;
    if (key === "Backspace" && atStart && asks !== undefined && !sending) removeModel();
    return undefined;
  };
  return { box, change, field, place, models, send, removeModel, onKeyDown };
}

export function SideBox(props: SideBoxProps) {
  const { application, working } = props;
  const { t } = useTranslation();
  const { box, change, field, place, models, send, removeModel, onKeyDown } = useSideBox(props);
  const { text, asks, unsent, sending = false } = box;
  return (
    <div data-part="side-box" className="mx-4 mb-3 flex flex-col gap-2">
      <NotAsked {...{ unsent, asks }} />
      <AskedModelNote model={asks} held={sending} onRemove={removeModel} />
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
            aria-describedby="side-note"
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
          <div className={`${FOOT} justify-end`}>
            {working === undefined ? (
              <SendSide {...{ text, sending }} />
            ) : (
              <StopSide {...{ application }} question={working} />
            )}
          </div>
        </form>
      </div>
      <div className="flex flex-col gap-1 text-small text-ink-muted">
        {asks === undefined ? <Answers {...props} /> : null}
        <p id="side-note">{t("side.toProvider")}</p>
      </div>
    </div>
  );
}
