import { Menu } from "@base-ui/react/menu";
import { ChevronUp } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon } from "@applycalm/ui";
import type { Agent } from "../../shared/job.ts";
import type { CodexAccount } from "../../shared/settings.ts";
import type { CodexOverview } from "../../shared/settings-info.ts";
import type { Choice } from "../settings/providers/CodexControls.tsx";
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
import { AgentName } from "./AgentName.tsx";
import {
  EffortColumn,
  HEADING,
  type PickChoice,
  PickItem,
  type PickPart,
  SpeedSegments,
  StatusItem,
} from "./AgentTraits.tsx";
import {
  agentTraits,
  agentWords,
  listsModels,
  modelRows,
  onAccount,
  pickedEffort,
  modelsStatus,
  ready,
} from "./agent-pick.ts";

/** The value of the person's own Codex, and of Codex's own model. No account id is empty. */
const OWN = "";

interface PickGroupProps {
  readonly label: string;
  readonly choices: readonly PickChoice[];
  readonly selected: string | null;
  readonly onPick: (value: string) => void;
  /** Words after the items, such as that the models are being read. */
  readonly after?: ReactNode;
}

/**
 * One part of the agent, as a group of the menu. Picking keeps the menu open for the next part.
 * A later group's rule is drawn inside its heading, so every item stands on a line of 32 px.
 */
function PickGroup({ label, choices, selected, onPick, after }: PickGroupProps) {
  return (
    <Menu.Group className="group/pick">
      <Menu.GroupLabel className={`${HEADING} border-line group-not-first/pick:border-t`}>
        {label}
      </Menu.GroupLabel>
      <Menu.RadioGroup
        value={selected}
        onValueChange={(value: unknown) => {
          if (typeof value === "string") onPick(value);
        }}
      >
        {choices.map((choice) => (
          <PickItem key={choice.value} choice={choice} selected={choice.value === selected} />
        ))}
      </Menu.RadioGroup>
      {after}
    </Menu.Group>
  );
}

/** Codex's check in the agent's account, read each time the menu opens until one lists models. */
function useCatalog(
  account: string | null,
  open: boolean,
  read: (account: string | null) => Promise<CodexView>,
): CodexView {
  const [catalogs, setCatalogs] = useState<Readonly<Record<string, CodexView>>>({});
  const asked = useRef(new Set<string>());
  useEffect(() => {
    const key = account ?? OWN;
    if (!open || asked.current.has(key)) return;
    asked.current.add(key);
    const readOne = async () => {
      const view = await read(account);
      // A check that lists no models, as when Codex is signed out, is read again next time.
      if (!listsModels(view)) asked.current.delete(key);
      setCatalogs((current) => ({ ...current, [key]: view }));
    };
    void readOne();
  }, [account, open, read]);
  return catalogs[account ?? OWN] ?? "loading";
}

/**
 * Codex's own model, then the account's models, and a picked model the list lacks by its id. The
 * column is too narrow to name Codex's own model in the first row, so its row in the list says it.
 */
function useModelChoices(overview: CodexOverview | undefined, model: string | null): Choice[] {
  const { t } = useTranslation();
  const { named, listed, missing } = modelRows(overview, model);
  return [
    {
      value: OWN,
      label:
        named === null
          ? t("settings.providers.modelDefault")
          : t("settings.providers.modelDefaultNamed", { model: named }),
    },
    ...listed.map((item): Choice => ({
      value: item.id,
      label: item.name,
      fromCodex: true,
      ...(item.own ? { note: t("composer.ownModel") } : {}),
    })),
    ...(missing === null ? [] : [{ value: missing, label: missing, fromCodex: true }]),
  ];
}

interface ChoicesProps {
  readonly agent: Agent;
  readonly accounts: readonly CodexAccount[];
  readonly catalog: CodexView;
  readonly onPick: PickPart;
}

/** The accounts and the models of the picked one, in the menu's first column. */
function AccountAndModel({ agent, accounts, catalog, onPick }: ChoicesProps) {
  const { t } = useTranslation();
  const overview = ready(catalog);
  const models = useModelChoices(overview, agent.model);
  const words = {
    checking: t("composer.checkingModels"),
    failed: t("composer.modelsFailed"),
    homeChanged: t("composer.homeChanged"),
  };
  const why = modelsStatus(catalog);
  const status = why === undefined ? undefined : words[why];
  return (
    <div data-part="agent-models" className="min-h-0 min-w-0 flex-1 overflow-y-auto p-1">
      <PickGroup
        label={t("composer.account")}
        choices={[
          { value: OWN, label: t("composer.ownCodex") },
          ...accounts.map((account) => ({ value: account.id, label: account.name, typed: true })),
        ]}
        selected={agent.account ?? OWN}
        onPick={(account) => onPick(onAccount(agent, account === OWN ? null : account))}
      />
      <PickGroup
        label={t("composer.model")}
        choices={models}
        selected={agent.model ?? OWN}
        onPick={(model) => onPick({ model: model === OWN ? null : model })}
        after={status === undefined ? null : <StatusItem words={status} />}
      />
    </div>
  );
}

/**
 * The menu's parts, laid out as T3 Code's model picker: the reasoning levels of the picked model
 * in a column beside the models, and its speed in the foot, over the note.
 */
function AgentChoices(props: ChoicesProps) {
  const { t } = useTranslation();
  const overview = ready(props.catalog);
  const speed = overview === undefined ? null : agentTraits(overview, props.agent).speed;
  return (
    <>
      {/* In a short window each column scrolls, and the foot stays in sight. */}
      <div className="flex min-h-0">
        <AccountAndModel {...props} />
        <EffortColumn row={pickedEffort(overview, props.agent)} onPick={props.onPick} />
      </div>
      {/* The foot's words start on the line the items' words start on. */}
      <div className="flex shrink-0 flex-col gap-1 border-t border-line p-1">
        {speed === null ? null : <SpeedSegments row={speed} onPick={props.onPick} />}
        <p className="px-2 py-1 text-small text-ink-muted">{t("composer.nextTurn")}</p>
      </div>
    </>
  );
}

/**
 * Focuses the picked reasoning level, else the column's first, as T3 Code's focusEffort. False
 * while the menu has no column of levels yet, as while the account's models are read.
 */
function focusLevel(popup: HTMLElement | null): boolean {
  const column = popup?.querySelector("[data-part=agent-efforts]");
  if (column == null) return false;
  const level =
    column.querySelector<HTMLElement>("[role=menuitemradio][aria-checked=true]") ??
    column.querySelector<HTMLElement>("[role=menuitemradio]");
  level?.focus({ preventScroll: true });
  level?.scrollIntoView({ block: "nearest" });
  return true;
}

interface PickerKeys {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly popup: RefObject<HTMLDivElement | null>;
  readonly catalog: CodexView;
}

/**
 * T3 Code's mod+Shift+M, which opens or closes the picker, and mod+Shift+E, which opens it at the
 * reasoning levels or moves there in the open picker. Another menu or a dialog keeps the keys.
 */
function usePickerKeys({ open, setOpen, popup, catalog }: PickerKeys) {
  // The levels mod+Shift+E asked for, until they take the focus or the person does anything else.
  const toLevel = useRef(false);
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    // Heard before the menu's own handlers, which may keep a key to themselves.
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
        setOpen(!open);
        return;
      }
      toLevel.current = !(open && settled && focusLevel(popup.current));
      if (!open) setOpen(true);
    };
    addEventListener("keydown", press);
    return () => removeEventListener("keydown", press);
  }, [open, setOpen, settled, popup]);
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

interface AgentPickerProps {
  readonly agent: Agent;
  readonly accounts: readonly CodexAccount[];
  /** Codex's check in an account's home, or the person's own when null, which lists its models. */
  readonly readCatalog: (account: string | null) => Promise<CodexView>;
  /** Takes the part of the agent the person changed. */
  readonly onPick: PickPart;
}

/**
 * The agent that runs the application's next turn: the Codex account, model, reasoning and speed,
 * in the message box as T3 Code's model picker is. A pick applies from the next turn.
 */
export function AgentPicker({ agent, accounts, readCatalog, onPick }: AgentPickerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const catalog = useCatalog(agent.account, open, readCatalog);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const keys = usePickerKeys({ open, setOpen, popup, catalog });
  return (
    <Menu.Root
      open={open}
      onOpenChange={keys.onOpenChange}
      onOpenChangeComplete={keys.onOpenChangeComplete}
    >
      <Menu.Trigger
        ref={trigger}
        title={withShortcut(t, t("composer.agent"), AGENT_PICKER)}
        data-part="agent-picker"
        data-part-edge="end"
        className={`inline-flex h-8 min-w-0 max-w-full items-center gap-1 rounded-control px-2 text-small text-ink-muted hover:bg-sunken hover:text-ink data-popup-open:bg-sunken ${FOCUS}`}
      >
        <span className="sr-only">{t("composer.agent")}</span>
        <AgentName bolt agent={agentWords(agent, accounts, ready(catalog))} />
        <Icon icon={ChevronUp} className="shrink-0" />
      </Menu.Trigger>
      <Menu.Portal>
        {/* The browser's view covers what lies under it, so the menu is as wide as the message box
            and stands over it: with no room it scrolls, and never flips or moves beside it. */}
        <Menu.Positioner
          anchor={() => trigger.current?.closest("form") ?? trigger.current}
          side="top"
          align="end"
          collisionAvoidance={{ align: "shift", fallbackAxisSide: "none" }}
          className="z-30"
        >
          <Menu.Popup
            ref={popup}
            className="mb-1 flex max-h-(--available-height) w-(--anchor-width) flex-col overflow-hidden rounded-card border border-line bg-raised text-ink shadow-menu outline-none"
          >
            <AgentChoices agent={agent} accounts={accounts} catalog={catalog} onPick={onPick} />
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
