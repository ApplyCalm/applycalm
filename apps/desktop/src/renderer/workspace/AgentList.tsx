// The agent picker's first column: a search box over the accounts and the models of the picked
// one, as T3 Code's model picker has over its models (ModelPickerContent.tsx). The list stays open
// inside the picker, and the box keeps the keys while Up and Down light a choice.
import { Combobox } from "@base-ui/react/combobox";
import { Check } from "lucide-react";
import type { KeyboardEvent, RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Icon, SearchBox } from "@applycalm/ui";
import type { Agent } from "../../shared/job.ts";
import type { CodexAccount } from "../../shared/settings.ts";
import type { CodexOverview } from "../../shared/settings-info.ts";
import { pickerWords } from "../picker-words.ts";
import type { Choice } from "../settings/providers/CodexControls.tsx";
import type { CodexView } from "../settings/providers/provider-status.ts";
import { HEADING, Note, type PickChoice, type PickPart, ROW, Words } from "./AgentTraits.tsx";
import { modelRows, modelsStatus, onAccount, ready } from "./agent-pick.ts";

/** The value of the person's own Codex, and of Codex's own model. No account id is empty. */
const OWN = "";

type Kind = "account" | "model" | "openCode" | "pi";

interface Item extends PickChoice {
  readonly kind: Kind;
  readonly key: string;
}

interface ItemGroup {
  readonly label: string;
  readonly items: readonly Item[];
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

const itemsOf = (kind: Kind, choices: readonly PickChoice[]): Item[] =>
  choices.map((choice) => ({ ...choice, kind, key: `${kind}:${choice.value}` }));

/** The accounts, then the models of the picked one, each group with its heading. */
function useGroups({ agent, accounts, catalog, directModel, piModel }: AgentListProps) {
  const { t } = useTranslation();
  const models = useModelChoices(ready(catalog), agent.model);
  const groups: ItemGroup[] = [
    {
      label: t("composer.account"),
      items: itemsOf("account", [
        { value: OWN, label: t("composer.ownCodex") },
        ...accounts.map((account) => ({ value: account.id, label: account.name, typed: true })),
      ]),
    },
  ];
  if (!agent.pi && !agent.openCode)
    groups.push({ label: t("composer.model"), items: itemsOf("model", models) });
  const available = new Set([directModel, agent.openCode ? agent.model : null]);
  const choices = [...available].flatMap((id) =>
    id ? [{ value: id, label: id, fromCodex: true }] : [],
  );
  if (choices.length)
    groups.push({
      label: t("settings.providers.names.opencode"),
      items: itemsOf("openCode", choices),
    });
  const pi = [...new Set([piModel, agent.pi ? agent.model : null])].flatMap((id) =>
    id ? [{ value: id, label: id, fromCodex: true }] : [],
  );
  if (pi.length) groups.push({ label: t("settings.providers.names.pi"), items: itemsOf("pi", pi) });
  const picked = agent.pi
    ? [`pi:${agent.model}`]
    : agent.openCode
      ? [`openCode:${agent.model}`]
      : [`account:${agent.account ?? OWN}`, `model:${agent.model ?? OWN}`];
  const chosen = groups.flatMap((group) => group.items).filter((item) => picked.includes(item.key));
  return { groups, chosen };
}

/** A choice of the list, with its note until it is picked, and then its mark. */
function ListItem({ item, picked }: { readonly item: Item; readonly picked: boolean }) {
  return (
    <Combobox.Item value={item} className={`${ROW} data-highlighted:bg-sunken`}>
      <Words grow choice={item} />
      <Note choice={item} picked={picked} />
      <Combobox.ItemIndicator>
        <Icon icon={Check} />
      </Combobox.ItemIndicator>
    </Combobox.Item>
  );
}

/** Why the models column lists no model of the account, said as it changes. */
function ModelsStatus({ catalog }: { readonly catalog: CodexView }) {
  const { t } = useTranslation();
  const words = {
    checking: t("composer.checkingModels"),
    failed: t("composer.modelsFailed"),
    homeChanged: t("composer.homeChanged"),
  };
  const why = modelsStatus(catalog);
  return (
    <Combobox.Status className="px-2 text-small text-ink-muted empty:hidden not-empty:py-1.5">
      {why === undefined ? null : words[why]}
    </Combobox.Status>
  );
}

interface AgentListProps {
  readonly piModel?: string | undefined;
  readonly directModel?: string | undefined;
  readonly agent: Agent;
  readonly accounts: readonly CodexAccount[];
  readonly catalog: CodexView;
  readonly onPick: PickPart;
  /** After a model is picked, the model in use too, so its levels can take the focus (T3 Code). */
  readonly onModelPicked: (model: string | null) => void;
  readonly search: {
    readonly query: string;
    readonly setQuery: (query: string) => void;
    readonly takeTyped: () => string;
  };
  readonly searchRef: RefObject<HTMLInputElement | null>;
  readonly onClose: () => void;
}

/** What a pick of an item does: the agent takes it, and the picker stays open. */
function usePick(props: AgentListProps) {
  return (item: Item | undefined) => {
    if (item === undefined) return;
    const value = item.value === OWN ? null : item.value;
    if (item.kind === "pi") {
      if (!props.agent.pi || props.agent.model !== value) props.onPick({ pi: true, model: value });
      return;
    }
    if (item.kind === "openCode") {
      if (!props.agent.openCode || props.agent.model !== value)
        props.onPick({ openCode: true, model: value });
      return;
    }
    if (item.kind === "model") {
      if (value !== props.agent.model) props.onPick({ model: value });
      props.onModelPicked(value);
      return;
    }
    // Base UI empties the box after a pick, so another account's models all show, as in T3 Code.
    if (props.agent.pi || props.agent.openCode) props.onPick({ account: value, model: null });
    else if (value !== props.agent.account) props.onPick(onAccount(props.agent, value));
  };
}

/**
 * The item a pick changed: the one it added, or the one in use, which Base UI lets go of when it
 * is picked again, as a list of many picks does.
 */
const pickedOf = (chosen: readonly Item[], next: readonly Item[]): Item | undefined =>
  next.find((item) => !chosen.some((was) => was.key === item.key)) ??
  chosen.find((was) => !next.some((item) => item.key === was.key));

/** The list's groups, each under its heading. The later group's rule is drawn in its heading. */
function Groups({ chosen }: { readonly chosen: readonly Item[] }) {
  return (
    <Combobox.List className="min-h-0 overflow-y-auto">
      {(group: ItemGroup) => (
        <Combobox.Group key={group.label} items={group.items} className="group/pick">
          <Combobox.GroupLabel className={`${HEADING} border-line group-not-first/pick:border-t`}>
            {group.label}
          </Combobox.GroupLabel>
          <Combobox.Collection>
            {(item: Item) => (
              <ListItem
                key={item.key}
                item={item}
                picked={chosen.some((was) => was.key === item.key)}
              />
            )}
          </Combobox.Collection>
        </Combobox.Group>
      )}
    </Combobox.List>
  );
}

/** The accounts and the models, under a box that narrows both. A pick keeps the picker open. */
export function AgentList(props: AgentListProps) {
  const { t } = useTranslation();
  const { contains } = Combobox.useFilter();
  const { groups, chosen } = useGroups(props);
  const pick = usePick(props);
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // The list's own Escape would only clear it, so the picker closes, as T3 Code's does. An
    // Escape that ends a composition is the input method's, as for every popup.
    if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    props.onClose();
  };
  return (
    <Combobox.Root
      inline
      open
      multiple
      items={groups}
      value={chosen}
      onValueChange={(next: Item[]) => pick(pickedOf(chosen, next))}
      inputValue={props.search.query}
      onInputValueChange={props.search.setQuery}
      autoHighlight
      isItemEqualToValue={(item: Item, value: Item) => item.key === value.key}
      itemToStringLabel={(item: Item) => item.label}
      // A name typed with a composed accent matches one stored with a separate mark (T3 Code).
      filter={(item: Item, typed: string) =>
        contains(item.label.normalize("NFC"), typed.normalize("NFC"))
      }
    >
      <div data-part="agent-models" className="flex min-h-0 min-w-0 flex-1 flex-col p-1">
        <SearchBox
          query={props.search.query}
          words={pickerWords(t)}
          takeTyped={props.search.takeTyped}
          inputRef={props.searchRef}
          onKeyDown={onKeyDown}
        />
        <Combobox.Empty className="px-2 py-1.5 text-small text-ink-muted empty:hidden">
          {pickerWords(t).none}
        </Combobox.Empty>
        <Groups chosen={chosen} />
        {props.agent.pi || props.agent.openCode ? null : <ModelsStatus catalog={props.catalog} />}
      </div>
    </Combobox.Root>
  );
}
