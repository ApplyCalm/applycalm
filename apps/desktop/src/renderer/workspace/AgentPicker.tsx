import { Menu } from "@base-ui/react/menu";
import { ChevronUp } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FOCUS, Icon } from "@applycalm/ui";
import type { Agent } from "../../shared/job.ts";
import type { CodexAccount } from "../../shared/settings.ts";
import type { CodexOverview } from "../../shared/settings-info.ts";
import { type Choice, ChoiceItems, ITEM_CLASS } from "../settings/providers/CodexControls.tsx";
import type { CodexView } from "../settings/providers/provider-status.ts";
import type { EffortRow, SpeedRow } from "../settings/providers/codex-traits.ts";
import { useEffortChoices, useSpeedChoices } from "../settings/providers/TraitPickers.tsx";
import { AgentName } from "./AgentName.tsx";
import { agentTraits, agentWords, listsModels, onAccount, ready } from "./agent-pick.ts";

/** The value of the person's own Codex, and of Codex's own model. No account id is empty. */
const OWN = "";

/** Changes one part of the agent. */
type PickPart = (change: Partial<Agent>) => void;

interface PickGroupProps {
  readonly label: string;
  readonly choices: readonly Choice[];
  readonly selected: string | null;
  readonly onPick: (value: string) => void;
  /** Words after the items, such as that the models are being read. */
  readonly after?: ReactNode;
}

/** One part of the agent, as a group of the menu. Picking keeps the menu open for the next part. */
function PickGroup({ label, choices, selected, onPick, after }: PickGroupProps) {
  return (
    <Menu.Group className="border-t border-line py-1 first:border-t-0">
      <Menu.GroupLabel className="flex h-7 items-center px-2 text-small text-ink-muted">
        {label}
      </Menu.GroupLabel>
      <Menu.RadioGroup
        value={selected}
        onValueChange={(value: unknown) => {
          if (typeof value === "string") onPick(value);
        }}
      >
        <ChoiceItems choices={choices} closeOnClick={false} />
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

/** Codex's own model, then the account's models, and a picked model the list lacks by its id. */
function useModelChoices(overview: CodexOverview | undefined, model: string | null): Choice[] {
  const { t } = useTranslation();
  const own = overview?.ownModel ?? null;
  const listed = (overview?.models ?? []).map((item): Choice => ({
    value: item.id,
    label: item.displayName,
    fromCodex: true,
  }));
  const missing = model !== null && !listed.some((item) => item.value === model);
  return [
    {
      value: OWN,
      label:
        own === null
          ? t("settings.providers.modelDefault")
          : t("settings.providers.modelDefaultNamed", { model: own }),
    },
    ...listed,
    ...(missing ? [{ value: model, label: model, fromCodex: true }] : []),
  ];
}

const StatusItem = ({ words }: { readonly words: string }) => (
  <Menu.Item disabled className={`${ITEM_CLASS} text-small text-ink-muted`}>
    {words}
  </Menu.Item>
);

function EffortGroup({ row, onPick }: { readonly row: EffortRow; readonly onPick: PickPart }) {
  const { t } = useTranslation();
  const choices = useEffortChoices(row);
  return (
    <PickGroup
      label={t("composer.reasoning")}
      choices={choices}
      selected={row.selected}
      onPick={(effort) => onPick({ effort })}
    />
  );
}

function SpeedGroup({ row, onPick }: { readonly row: SpeedRow; readonly onPick: PickPart }) {
  const { t } = useTranslation();
  const choices = useSpeedChoices(row);
  return (
    <PickGroup
      label={t("composer.speed")}
      choices={choices}
      selected={row.selected}
      onPick={(serviceTier) => onPick({ serviceTier })}
    />
  );
}

interface ChoicesProps {
  readonly agent: Agent;
  readonly accounts: readonly CodexAccount[];
  readonly catalog: CodexView;
  readonly onPick: PickPart;
}

/** The account, then the model, reasoning and speed its catalog offers. */
function AgentChoices({ agent, accounts, catalog, onPick }: ChoicesProps) {
  const { t } = useTranslation();
  const overview = ready(catalog);
  const models = useModelChoices(overview, agent.model);
  const traits = overview === undefined ? undefined : agentTraits(overview, agent);
  const effort = traits?.effort ?? null;
  const speed = traits?.speed ?? null;
  const status =
    catalog === "loading"
      ? t("composer.checkingModels")
      : overview === undefined
        ? t("composer.modelsFailed")
        : undefined;
  return (
    <>
      <PickGroup
        label={t("composer.account")}
        choices={[
          { value: OWN, label: t("composer.ownCodex") },
          ...accounts.map((account) => ({ value: account.id, label: account.name })),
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
      {effort === null ? null : <EffortGroup row={effort} onPick={onPick} />}
      {speed === null ? null : <SpeedGroup row={speed} onPick={onPick} />}
    </>
  );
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
  return (
    <Menu.Root open={open} onOpenChange={setOpen}>
      <Menu.Trigger
        data-part="agent-picker"
        data-part-edge="end"
        className={`inline-flex h-8 min-w-0 max-w-full items-center gap-1 rounded-control px-2 text-small text-ink-muted hover:bg-sunken hover:text-ink data-popup-open:bg-sunken ${FOCUS}`}
      >
        <span className="sr-only">{t("composer.agent")}</span>
        <AgentName agent={agentWords(agent, accounts, ready(catalog))} />
        <Icon icon={ChevronUp} className="shrink-0" />
      </Menu.Trigger>
      <Menu.Portal>
        {/* The browser's view covers what lies under it, so a menu with no room stays over the
            picker: it slides along the foot and scrolls, and never flips or moves beside it. */}
        <Menu.Positioner
          side="top"
          align="end"
          collisionAvoidance={{ align: "shift", fallbackAxisSide: "none" }}
          className="z-30"
        >
          <Menu.Popup className="mb-1 flex max-h-(--available-height) w-72 flex-col rounded-card border border-line bg-raised p-1 text-ink shadow-menu outline-none">
            {/* In a short window the parts scroll, and the note under them stays in sight. */}
            <div className="min-h-0 overflow-y-auto">
              <AgentChoices agent={agent} accounts={accounts} catalog={catalog} onPick={onPick} />
            </div>
            <p className="shrink-0 border-t border-line px-2 pt-2 pb-1 text-small text-ink-muted">
              {t("composer.nextTurn")}
            </p>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
