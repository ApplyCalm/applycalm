import { Popover } from "@base-ui/react/popover";
import { ChevronDown, ChevronUp } from "lucide-react";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon, typesLetter, useInertBehind, useSearch } from "@applycalm/ui";
import type { Agent } from "../../shared/job.ts";
import { providerOf } from "../../shared/providers.ts";
import { type AccountColour } from "../../shared/account-look.ts";
import { directionOf } from "../../shared/settings.ts";
import { ColouredMark } from "../account-colour.tsx";
import { colourIn } from "../colour-in.ts";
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
import { isCodexSource, sourceOf, usePickResult } from "./pending-picks.ts";
import { AgentList } from "./AgentList.tsx";
import { AgentName } from "./AgentName.tsx";
import { EffortColumn, type PickPart, SpeedSegments, wrapTab } from "./AgentTraits.tsx";
import { AntigravityMark, ClaudeMark, CodexMark, GrokMark, KiroMark } from "./ProviderMark.tsx";
import type { Marks } from "./ProviderRail.tsx";
import { PickerNotice } from "./PickerNotice.tsx";
import { useMarkFits } from "./mark-room.ts";
import { useAsked } from "./menu-ask.ts";
import { agentTraits, agentWords, pickedEffort, ready } from "./agent-pick.ts";
import { toolEffortRow } from "../settings/providers/codex-traits.ts";
import { providerName } from "../settings/providers/provider-words.ts";
import { type ModelProps, useModelBrowser } from "./picker-models.ts";
import { addedTo, type AddedSetups, keyOf, setupOf } from "./sources.ts";

/** Each mark in its company's own colour. Codex and Grok Build are in the colour of the text. */
export const MARKS: Marks = {
  codex: <CodexMark />,
  claude: (
    <span className="contents text-mark-claude">
      <ClaudeMark />
    </span>
  ),
  antigravity: (
    <span className="contents text-mark-antigravity">
      <AntigravityMark />
    </span>
  ),
  grok: <GrokMark />,
  kiro: (
    <span className="contents text-mark-kiro">
      <KiroMark />
    </span>
  ),
};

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
  /** Whether the shortcuts open this picker, as they do the one of the page. */
  readonly listens: boolean;
}

/**
 * T3 Code's mod+Shift+M, which opens or closes the picker, and mod+Shift+E, which opens it at the
 * reasoning levels or moves there in the open picker. Another menu or a dialog keeps the keys.
 */
function usePickerKeys(keys: PickerKeys) {
  const { open, setOpen, openTyping, popup, catalog, listens } = keys;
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
    if (!listens) return undefined;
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
  }, [open, setOpen, openTyping, settled, popup, listens]);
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
  const account = setupOf(sourceOf(agent));
  const [wanted, setWanted] = useState<{ model: string | null; account: string | null }>();
  useEffect(() => {
    if (wanted?.model !== model || wanted.account !== account) return undefined;
    const frame = requestAnimationFrame(() => {
      focusLevel(popup.current);
      setWanted(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [wanted, model, account, popup]);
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
  /** What a pick applies to, or nothing for the next turn of an application. */
  readonly applies?: string;
  /** The same for the message box of a new application, over which it stands as over any other. */
  readonly starts?: string;
  /** The provider to open at, once, as Settings asked, and what then forgets it. */
  readonly opensAt?: string | undefined;
  readonly onOpened?: () => void;
  /** What the button and its open list are called, or nothing for "Agent". */
  readonly name?: string;
  /** The model's name, for a button that names it before its account. */
  readonly modelFirst?: string;
}

interface ButtonProps {
  readonly name: AgentPickerProps["name"];
  readonly agent: Agent;
  readonly added: AddedSetups;
  /** The colour of the account in use, on its mark. */
  readonly colour: AccountColour | undefined;
  readonly catalog: CodexView;
  /** The model's name in its provider's list, once the list is read. */
  readonly modelName: string | undefined;
  readonly modelFirst: AgentPickerProps["modelFirst"];
  readonly trigger: RefObject<HTMLButtonElement | null>;
  /** Whether it is a dialog's field, and not a button in the message box's foot. */
  readonly field: boolean;
  readonly none: AgentPickerProps["none"];
  readonly gone: AgentPickerProps["gone"];
  /** Opens the picker with a letter typed on the button in its search, as on every dropdown. */
  readonly onLetter: (letter: string) => void;
}

const IN_FOOT = "inline-flex h-8 max-w-full text-ink-muted hover:text-ink";
const AS_FIELD = "flex h-9 w-full border border-line-strong bg-surface text-ink";

/** The button that names the agent, of the next turn in the message box's foot. */
function PickerButton(props: ButtonProps) {
  const { agent, added, catalog, modelName, trigger, field, none, onLetter } = props;
  const { t } = useTranslation();
  const name = props.name ?? t("composer.agent");
  const language = useLanguage();
  const markFits = useMarkFits(trigger);
  const onCodex = isCodexSource(sourceOf(agent));
  const unset = none ?? props.gone;
  const own = providerOf(agent);
  const setup = addedTo(added, own).find(({ id }) => id === agent.account);
  const words = onCodex
    ? agentWords(agent, added.accounts, ready(catalog))
    : { ...agent, name: setup?.name ?? null };
  const provider = providerName(t, own);
  const needsProvider =
    !unset && words.name !== null && words.name.trim().toLowerCase() !== provider.toLowerCase();
  return (
    <Popover.Trigger
      ref={trigger}
      title={none === undefined ? withShortcut(t, name, AGENT_PICKER) : name}
      data-part="agent-picker"
      data-part-edge={directionOf(language) === "rtl" ? "start" : "end"}
      onKeyDown={(event) => {
        if (!typesLetter(event)) return;
        event.preventDefault();
        onLetter(event.key);
      }}
      className={`${field ? AS_FIELD : IN_FOOT} min-w-0 items-center gap-1 rounded-control px-2 text-small hover:bg-lit data-popup-open:bg-lit ${FOCUS}`}
    >
      <span className="sr-only">{name}</span>
      {needsProvider ? <span className="sr-only">{provider}</span> : null}
      <span className={markFits && !unset ? "contents" : "hidden"}>
        <ColouredMark colour={props.colour}>
          {onCodex ? MARKS.codex : agent.cli ? MARKS[agent.cli] : null}
        </ColouredMark>
      </span>
      {unset ? (
        <span className="truncate">{unset}</span>
      ) : (
        <AgentName picker agent={words} modelName={modelName} modelFirst={props.modelFirst} />
      )}
      <Icon icon={field ? ChevronDown : ChevronUp} className="ms-auto shrink-0" />
    </Popover.Trigger>
  );
}

type ChoicesProps = Parameters<typeof AgentList>[0] & {
  readonly applies: string | undefined;
  readonly starts: string | undefined;
};

interface PopupProps {
  readonly name: AgentPickerProps["name"];
  readonly choices: Omit<ChoicesProps, "searchRef">;
  readonly trigger: RefObject<HTMLButtonElement | null>;
  readonly popupRef: RefObject<HTMLDivElement | null>;
  readonly height: number | null;
}

/**
 * The browser's view covers what lies under it, so the picker is as wide as the message box and
 * stands over it: with no room it scrolls, and never flips or moves beside it.
 */
const OVER_BOX = {
  side: "top",
  gap: "mb-1",
  collisionAvoidance: { align: "shift", fallbackAxisSide: "none" },
} as const;
/** In a dialog the picker opens downwards, and covers its own field where its list needs the room. */
const IN_DIALOG = {
  side: "bottom",
  gap: "mt-1",
  collisionAvoidance: { side: "shift", align: "shift", fallbackAxisSide: "none" },
} as const;

/**
 * The open picker, over the message box. The page waits inert behind it, as behind a dialog
 * (Question 82), and the search box has the keys when it opens.
 */
function PickerPopup({ name, choices, trigger, popupRef, height }: PopupProps) {
  const { t } = useTranslation();
  const searchRef = useRef<HTMLInputElement>(null);
  const place = choices.applies === undefined ? OVER_BOX : IN_DIALOG;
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
      <Popover.Positioner
        anchor={() => trigger.current?.closest("form, [data-part=agent-field]") ?? trigger.current}
        align="end"
        side={place.side}
        collisionAvoidance={place.collisionAvoidance}
        className="z-60"
      >
        <Popover.Popup
          ref={attach}
          data-part="agent-popup"
          aria-label={name ?? t("composer.agent")}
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
          className={`@container ${place.gap} flex max-h-(--available-height) w-(--anchor-width) flex-col overflow-hidden rounded-card border border-line bg-raised text-ink shadow-menu outline-none`}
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
  const { agent, readCatalog, onPick, name, none, gone, modelFirst, applies, starts } = props;
  const popup = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = usePickerSearch(popup);
  const browser = useModelBrowser(props, readCatalog, search.open);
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
    catalog: browser.tool ? browser.tool.status : browser.catalog,
    // A setting's picker stays on the page behind the others, where they are the ones to open.
    listens: none === undefined,
  });
  const { onOpenChange } = keys;
  useAsked(props, browser.browse, search.openWith);
  return (
    <Popover.Root
      open={search.open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={keys.onOpenChangeComplete}
    >
      <PickerButton
        {...{ agent, trigger, name, none, gone, modelFirst }}
        added={props}
        colour={colourIn(props, keyOf(sourceOf(agent)))}
        catalog={browser.catalog}
        modelName={browser.modelName}
        field={applies !== undefined}
        onLetter={search.openWith}
      />
      <PickerPopup
        name={name}
        choices={{
          marks: MARKS,
          agent,
          browser,
          onPick,
          applies,
          starts,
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
  const onCodex = isCodexSource(sourceOf(props.agent));
  const overview = onCodex ? ready(props.browser.catalog) : undefined;
  const { tool, unset } = props.browser;
  const used = tool?.model;
  const speed = overview === undefined || unset ? null : agentTraits(overview, props.agent).speed;
  return (
    <>
      {/* In a short window each column scrolls, and the foot stays in sight. */}
      <div className="flex min-h-0 flex-1">
        <AgentList {...props} />
        {unset ? null : tool && used ? (
          <EffortColumn
            row={toolEffortRow(used.reasoningEfforts, props.agent.effort)}
            model={used.name}
            checking={tool.status === "loading"}
            onPick={({ effort }) =>
              props.onPick({ ...tool.source, model: used.id, effort: effort || null })
            }
          />
        ) : !onCodex ? null : (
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
            {failed === "gone" ? t("composer.pickGone") : t("settings.saveFailed")}
          </p>
        ) : null}
        <PickerNotice {...props} />
      </div>
    </>
  );
}
