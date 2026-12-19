import { Popover } from "@base-ui/react/popover";
import { ChevronUp } from "lucide-react";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon, typesLetter, useInertBehind, useSearch } from "@applycalm/ui";
import type { Agent } from "../../shared/job.ts";
import type { CodexAccount } from "../../shared/settings.ts";
import { useLanguage } from "../i18n.ts";
import type { CodexView } from "../settings/providers/provider-status.ts";
import {
  AGENT_PICKER,
  EFFORT,
  heldOrComposing,
  onMac,
  popupOpen,
  pressedChord,
  withShortcut,
} from "../shortcuts.ts";
import { usePickResult } from "./pending-picks.ts";
import { AgentList } from "./AgentList.tsx";
import { AgentName } from "./AgentName.tsx";
import { EffortColumn, type PickPart, SpeedSegments, wrapTab } from "./AgentTraits.tsx";
import { CodexMark } from "./ProviderMark.tsx";
import { useMarkFits } from "./mark-room.ts";
import { agentTraits, agentWords, pickedEffort, ready } from "./agent-pick.ts";
import { piEffortRow } from "../settings/providers/pi-models.ts";
import { type ModelProps, useModelBrowser } from "./picker-models.ts";

/**
 * Focuses the picked reasoning level, else the column's first, as T3 Code's focusEffort. False
 * while the picker has no column of levels yet, as while the account's models are read.
 */
function focusLevel(popup: HTMLElement | null): boolean {
  const column = popup?.querySelector("[data-part=agent-efforts]");
  if (column == null) return false;
  const level =
    column.querySelector<HTMLElement>("[role=radio][aria-checked=true]") ??
    column.querySelector<HTMLElement>("[role=radio]");
  level?.focus({ preventScroll: true });
  level?.scrollIntoView({ block: "nearest" });
  return true;
}

interface PickerKeys {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  /** Opens the picker, with the letters typed until its search box takes the keys. */
  readonly openTyping: () => void;
  readonly popup: RefObject<HTMLDivElement | null>;
  readonly catalog: CodexView | undefined;
}

/**
 * T3 Code's mod+Shift+M, which opens or closes the picker, and mod+Shift+E, which opens it at the
 * reasoning levels or moves there in the open picker. Another menu or a dialog keeps the keys.
 */
function usePickerKeys({ open, setOpen, openTyping, popup, catalog }: PickerKeys) {
  // The levels mod+Shift+E asked for, until they take the focus or the person does anything else.
  const toLevel = useRef(false);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    // Heard before the picker's own handlers, which may keep a key to themselves.
    const drop = (event: Event): void => {
      if (!(event instanceof KeyboardEvent && pressedChord(event, onMac(), EFFORT)))
        toLevel.current = false;
    };
    addEventListener("keydown", drop, true);
    addEventListener("pointerdown", drop, true);
    return () => {
      removeEventListener("keydown", drop, true);
      removeEventListener("pointerdown", drop, true);
    };
  }, []);
  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      const mac = onMac();
      const toggle = pressedChord(event, mac, AGENT_PICKER);
      if (!toggle && !pressedChord(event, mac, EFFORT)) return;
      if (heldOrComposing(event) || (!open && popupOpen())) return;
      event.preventDefault();
      if (toggle) {
        if (open) setOpen(false);
        else openTyping();
        return;
      }
      toLevel.current = !(open && settled && focusLevel(popup.current));
      if (!open) setOpen(true);
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [open, setOpen, openTyping, settled, popup]);
  useEffect(() => {
    // A catalog being read has no levels yet. A failed one read again shows its failure meanwhile,
    // so the wait goes on until the new answer.
    if (!settled || !toLevel.current || catalog === "loading") return;
    if (focusLevel(popup.current)) toLevel.current = false;
  }, [settled, catalog, popup]);
  return {
    onOpenChange: (next: boolean) => {
      if (!next) toLevel.current = false;
      setOpen(next);
    },
    onOpenChangeComplete: setSettled,
  };
}

/**
 * Keep the search box and provider buttons still as a search or tab narrows the list.
 */
function usePickerSearch(popup: RefObject<HTMLDivElement | null>) {
  const search = useSearch();
  const [height, setHeight] = useState<number | null>(null);
  const setQuery = (next: string) => {
    // offsetHeight rounds to a whole pixel, which would still move the box half of one.
    setHeight(popup.current?.getBoundingClientRect().height ?? null);
    search.setQuery(next);
  };
  const setOpen = (next: boolean) => {
    if (!next) setHeight(null);
    search.setOpen(next);
  };
  return { ...search, setQuery, setOpen, height };
}

/**
 * Gives the focus to the levels of a picked model once the agent has it, as T3 Code's focusEffort.
 * The app takes a pick a moment later, and until then the column holds the old model's levels.
 */
function useLevelsAfterPick(agent: Agent, popup: RefObject<HTMLDivElement | null>) {
  const { model } = agent;
  const account = agent.pi ? "pi" : agent.account;
  const [wanted, setWanted] = useState<{ model: string | null; account: string | null }>();
  useEffect(() => {
    if (wanted?.model !== model || wanted.account !== account || agent.openCode) return undefined;
    const frame = requestAnimationFrame(() => {
      focusLevel(popup.current);
      setWanted(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [wanted, model, account, agent.openCode, popup]);
  return {
    picked: (next: string | null, source: string | null) =>
      setWanted({ model: next, account: source }),
    drop: () => setWanted(undefined),
  };
}

interface AgentPickerProps extends ModelProps {
  /** Codex's check in an account's home, or the person's own when null, which lists its models. */
  readonly readCatalog: (account: string | null) => Promise<CodexView>;
  /** Takes the part of the agent the person changed. */
  readonly onPick: PickPart;
}

interface ButtonProps {
  readonly agent: Agent;
  readonly accounts: readonly CodexAccount[];
  readonly catalog: CodexView;
  readonly trigger: RefObject<HTMLButtonElement | null>;
  /** Opens the picker with a letter typed on the button in its search, as on every dropdown. */
  readonly onLetter: (letter: string) => void;
}

/** The button in the message box's foot, which names the agent of the next turn. */
function PickerButton({ agent, accounts, catalog, trigger, onLetter }: ButtonProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const markFits = useMarkFits(trigger);
  const words =
    agent.pi || agent.openCode
      ? { ...agent, name: null }
      : agentWords(agent, accounts, ready(catalog));
  const provider = t("settings.providers.names.codex");
  const needsProvider =
    words.name !== null && words.name.trim().toLowerCase() !== provider.toLowerCase();
  return (
    <Popover.Trigger
      ref={trigger}
      title={withShortcut(t, t("composer.agent"), AGENT_PICKER)}
      data-part="agent-picker"
      data-part-edge={language === "ar" ? "start" : "end"}
      onKeyDown={(event) => {
        if (!typesLetter(event)) return;
        event.preventDefault();
        onLetter(event.key);
      }}
      className={`inline-flex h-8 min-w-0 max-w-full items-center gap-1 rounded-control px-2 text-small text-ink-muted hover:bg-sunken hover:text-ink data-popup-open:bg-sunken ${FOCUS}`}
    >
      <span className="sr-only">{t("composer.agent")}</span>
      {needsProvider ? <span className="sr-only">{provider}</span> : null}
      <span className={markFits ? "contents" : "hidden"}>
        {agent.pi || agent.openCode ? null : <CodexMark />}
      </span>
      <AgentName picker agent={words} />
      <Icon icon={ChevronUp} className="shrink-0" />
    </Popover.Trigger>
  );
}

type ChoicesProps = Parameters<typeof AgentList>[0];

interface PopupProps {
  readonly choices: Omit<ChoicesProps, "searchRef">;
  readonly trigger: RefObject<HTMLButtonElement | null>;
  readonly popupRef: RefObject<HTMLDivElement | null>;
  readonly height: number | null;
}

/**
 * The open picker, over the message box. The page waits inert behind it, as behind a dialog
 * (Question 82), and the search box has the keys when it opens.
 */
function PickerPopup({ choices, trigger, popupRef, height }: PopupProps) {
  const { t } = useTranslation();
  const searchRef = useRef<HTMLInputElement>(null);
  const { hold, release } = useInertBehind();
  // One ref for the popup's life, so the page behind does not turn live and inert at each render.
  const attach = useCallback(
    (shown: HTMLDivElement | null) => {
      popupRef.current = shown;
      const letGo = hold(shown);
      return () => {
        popupRef.current = null;
        letGo?.();
      };
    },
    [hold, popupRef],
  );
  return (
    <Popover.Portal container={document.body}>
      {/* The browser's view covers what lies under it, so the picker is as wide as the message
          box and stands over it: with no room it scrolls, and never flips or moves beside it. */}
      <Popover.Positioner
        anchor={() => trigger.current?.closest("form") ?? trigger.current}
        side="top"
        align="end"
        collisionAvoidance={{ align: "shift", fallbackAxisSide: "none" }}
        className="z-30"
      >
        <Popover.Popup
          ref={attach}
          data-part="agent-popup"
          aria-label={t("composer.agent")}
          onKeyDown={wrapTab}
          initialFocus={searchRef}
          // Runs on every close, before the focus goes back to the button, as the dialogs do.
          finalFocus={() => {
            release();
            return true;
          }}
          style={
            height === null ? undefined : { minHeight: `min(${height}px, var(--available-height))` }
          }
          className="@container mb-1 flex max-h-(--available-height) w-(--anchor-width) flex-col overflow-hidden rounded-card border border-line bg-raised text-ink shadow-menu outline-none"
        >
          <AgentChoices {...choices} searchRef={searchRef} />
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  );
}

/**
 * The agent that runs the application's next turn: the Codex account, model, reasoning and speed,
 * in the message box as T3 Code's model picker is. A pick applies from the next turn.
 */
export function AgentPicker(props: AgentPickerProps) {
  const { agent, accounts, readCatalog, onPick } = props;
  const popup = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = usePickerSearch(popup);
  const browser = useModelBrowser(props, readCatalog, search.open);
  const { catalog } = browser;
  const levels = useLevelsAfterPick(agent, popup);
  const keys = usePickerKeys({
    open: search.open,
    setOpen: (next) => {
      if (!next) {
        levels.drop();
        browser.browse(undefined);
      }
      search.setOpen(next);
    },
    openTyping: () => search.openWith(""),
    popup,
    catalog: agent.pi ? browser.piStatus : catalog,
  });
  const { onOpenChange } = keys;
  return (
    <Popover.Root
      open={search.open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={keys.onOpenChangeComplete}
    >
      <PickerButton
        agent={agent}
        accounts={accounts}
        catalog={catalog}
        trigger={trigger}
        onLetter={search.openWith}
      />
      <PickerPopup
        choices={{
          codex: <CodexMark />,
          agent,
          browser,
          onPick,
          search,
          onModelPicked: levels.picked,
          onClose: () => onOpenChange(false),
        }}
        trigger={trigger}
        popupRef={popup}
        height={search.height}
      />
    </Popover.Root>
  );
}

/**
 * The picker's parts, laid out as T3 Code's model picker: the reasoning levels of the picked model
 * in a column beside the models, and its speed in the foot, over the note.
 */
function AgentChoices(input: ChoicesProps) {
  const { t } = useTranslation();
  const { onPick, failed } = usePickResult(input.onPick);
  const props = { ...input, onPick };
  const overview =
    props.agent.pi || props.agent.openCode ? undefined : ready(props.browser.catalog);
  const pi = props.browser.piModel;
  const speed = overview === undefined ? null : agentTraits(overview, props.agent).speed;
  return (
    <>
      {/* In a short window each column scrolls, and the foot stays in sight. */}
      <div className="flex min-h-0 flex-1">
        <AgentList {...props} />
        {pi ? (
          <EffortColumn
            row={
              pi.reasoningEfforts.length || props.agent.effort
                ? piEffortRow(pi, props.agent.effort)
                : null
            }
            model={pi.name}
            checking={props.browser.piStatus === "loading"}
            onPick={({ effort }) =>
              props.onPick({ pi: true, model: pi.id, effort: effort || null })
            }
          />
        ) : props.agent.pi || props.agent.openCode ? null : (
          <EffortColumn
            row={pickedEffort(overview, props.agent)}
            onPick={props.onPick}
            model={
              overview?.models.find(
                (model) => model.id === (props.agent.model ?? overview.ownModel),
              )?.displayName
            }
          />
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-1 border-t border-line bg-sunken p-1">
        {speed === null ? null : <SpeedSegments row={speed} onPick={props.onPick} />}
        {failed ? (
          <p role="alert" className="px-2 text-small text-danger">
            {t("settings.saveFailed")}
          </p>
        ) : null}
        <PickerNotice {...props} />
      </div>
    </>
  );
}

function PickerNotice({ browser, agent, search }: ChoicesProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const list = search.query.trim() ? browser.searchGroups : browser.shown;
  const names = (id: string) => {
    const models = list.find((group) => group.id === id)?.items ?? [];
    const vendors = [...new Set(models.map((item) => item.value.split("/")[0] ?? item.value))];
    return new Intl.ListFormat(language, { type: "disjunction" }).format(vendors);
  };
  const providers = names("pi");
  const direct = names("openCode");
  const retired =
    browser.piModel &&
    agent.effort &&
    !browser.piModel.reasoningEfforts.some((level) => level === agent.effort);
  return (
    <div className="px-2 py-1 text-small text-ink-muted">
      {retired ? <p role="alert">{t("settings.providers.pi.retired")}</p> : null}
      {providers ? <p>{t("settings.providers.pi.sharing", { providers })}</p> : null}
      {direct ? <p>{t("settings.providers.openCode.sharing", { providers: direct })}</p> : null}
      <p>{t("composer.nextTurn")}</p>
    </div>
  );
}
