import { Combobox } from "@base-ui/react/combobox";
import { type KeyboardEvent, type RefObject, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, SearchBox } from "@applycalm/ui";
import type { Agent } from "../../shared/job.ts";
import { pickerWords } from "../picker-words.ts";
import { ModelsStatus } from "./ModelsStatus.tsx";
import { useModelHighlight } from "./model-highlight.ts";
import { heldOrComposing, onMac } from "../shortcuts.ts";
import { AgentRow, type ListProps } from "./AgentRow.tsx";
import type { PickPart } from "./AgentTraits.tsx";
import { type Marks, ProviderRail } from "./ProviderRail.tsx";
import { isCodexSource } from "./pending-picks.ts";
import { type Item, type ItemGroup, type ModelBrowser, selected } from "./picker-models.ts";
import { setupOf } from "./sources.ts";
import { favoriteOf } from "./starred-models.ts";

interface AgentListProps {
  readonly marks: Marks;
  readonly agent: Agent;
  readonly browser: ModelBrowser;
  readonly onPick: PickPart;
  /** After a model is picked, the model in use too, so its levels can take the focus (T3 Code). */
  readonly onModelPicked: (model: string | null, account: string | null) => void;
  readonly search: {
    readonly query: string;
    readonly setQuery: (query: string) => void;
    readonly takeTyped: () => string;
  };
  readonly searchRef: RefObject<HTMLInputElement | null>;
  readonly onClose: () => void;
}

/**
 * Keeps the picked row in sight: once the list is read, as the models of another provider may stand
 * over it, and as a taller foot takes room from the list. The model's row comes after its account's.
 * A search leads to its first row instead.
 */
function usePickedInSight(status: ModelBrowser["status"], searching: boolean) {
  const waits = status === "loading" || searching;
  // Hung on the list itself, as a change of the favourites puts another one in its place.
  return useCallback(
    (shown: HTMLDivElement | null) => {
      if (waits || shown === null) return undefined;
      // It also answers once by itself, when the picker has its place and its height.
      const resized = new ResizeObserver(() => {
        const picked = [...shown.querySelectorAll("[role=option][aria-selected=true]")];
        picked.at(-1)?.scrollIntoView({ block: "nearest" });
      });
      resized.observe(shown);
      return () => resized.disconnect();
    },
    [waits],
  );
}

/** What a pick of an item does: the agent takes it, and the picker stays open. */
function usePick(props: AgentListProps) {
  const latest = useRef<{ view: string; query: string } | undefined>(undefined);
  const view = props.browser.view;
  const { query } = props.search;
  useEffect(
    () => () => {
      if (latest.current?.view === view && latest.current.query === query)
        latest.current = undefined;
    },
    [view, query],
  );
  const choose = async (item: Item) => {
    const { browser } = props;
    const attempt = { view, query };
    latest.current = attempt;
    const kept = await browser.change(item, props.onPick);
    if (kept === undefined || latest.current !== attempt) return;
    if (query) props.search.setQuery("");
    if (
      query &&
      browser.view !== "all" &&
      (browser.view !== "favorites" || !browser.favorites.has(favoriteOf(item)))
    )
      browser.browse(item.source.id);
    if (item.kind !== "account") props.onModelPicked(kept.model ?? null, setupOf(item.source.id));
  };
  return (item: Item | undefined) => {
    if (item && !item.unavailable) void choose(item);
  };
}

/**
 * The item a pick changed: the one it added, or the one in use, which Base UI lets go of when it
 * is picked again, as a list of many picks does.
 */
const pickedOf = (chosen: readonly Item[], next: readonly Item[]): Item | undefined =>
  next.find((item) => !chosen.some((was) => was.key === item.key)) ??
  chosen.find((was) => !next.some((item) => item.key === was.key));

const holdsAccounts = (group: ItemGroup) => group.items.some((item) => item.kind === "account");

/**
 * One flat list, as T3 Code's: a row's mark tells its provider, and a screen reader hears the
 * name. Only the accounts have a heading in sight, as their names read like models.
 */
function Groups(list: ListProps) {
  return (
    <Combobox.List aria-label={list.label} className="min-h-0 overflow-y-auto not-empty:min-h-16">
      {(group: ItemGroup) => (
        <Combobox.Group
          key={group.id}
          items={group.items}
          className={holdsAccounts(group) ? "not-last:pb-1" : ""}
        >
          <Combobox.GroupLabel
            className={holdsAccounts(group) ? "px-2 pt-1 text-meta text-ink-muted" : "sr-only"}
          >
            {group.label}
          </Combobox.GroupLabel>
          <Combobox.Collection>
            {(item: Item) => <AgentRow key={item.key} item={item} list={list} />}
          </Combobox.Collection>
        </Combobox.Group>
      )}
    </Combobox.List>
  );
}

function useJumps(list: ListProps, select: (id: string) => void, pick: ReturnType<typeof usePick>) {
  useEffect(() => {
    const press = (event: globalThis.KeyboardEvent) => {
      if (
        heldOrComposing(event) ||
        event.altKey ||
        event.metaKey !== onMac() ||
        event.ctrlKey === onMac()
      )
        return;
      const tabs = ["favorites", "all", ...list.browser.sources.map((source) => source.id)];
      const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      if (event.shiftKey && offset) {
        event.preventDefault();
        event.stopPropagation();
        select(
          tabs[(tabs.indexOf(list.browser.view) + offset + tabs.length) % tabs.length] ?? "all",
        );
      } else if (!event.shiftKey && /^Digit[1-9]$/.test(event.code)) {
        event.preventDefault();
        event.stopPropagation();
        const item = list.jumps[Number(event.code.slice(-1)) - 1];
        pick(item);
      }
    };
    addEventListener("keydown", press, true);
    return () => removeEventListener("keydown", press, true);
  }, [list, select, pick]);
}

function useVisible(props: AgentListProps) {
  const { t } = useTranslation();
  const { contains } = Combobox.useFilter();
  const { browser, search } = props;
  const query = search.query.trim().normalize("NFC");
  const status = query ? browser.searchStatus : browser.status;
  const waiting = !query && browser.view === "favorites" && browser.directStatus.firstRead;
  const groups = (query ? browser.searchGroups : browser.shown)
    .filter((group) => !waiting || !isCodexSource(group.id))
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          contains(item.label.normalize("NFC"), query) ||
          // Codex's models do not say whose they are, as other providers' do.
          (isCodexSource(item.source.id) && contains(item.source.name.normalize("NFC"), query)) ||
          (item.alias && contains(item.alias.normalize("NFC"), query)),
      ),
    }))
    .filter((group) => group.items.length);
  const items = groups.flatMap((group) => group.items);
  const models = items.filter((item) => item.kind !== "account");
  const chosen = browser.unset ? [] : items.filter((item) => selected(props.agent, item));
  const jumps =
    status === "loading"
      ? []
      : models.filter((item) => !item.unavailable && item.value !== "").slice(0, 9);
  return {
    groups,
    searching: !!query,
    searchRef: props.searchRef,
    chosen,
    jumps,
    browser,
    status,
    marks: props.marks,
    label: t("composer.selectModel"),
  };
}

function searchKeys(event: KeyboardEvent<HTMLDivElement>, close: () => void) {
  if (!(event.target instanceof HTMLInputElement)) return;
  if (event.nativeEvent.isComposing) return;
  // Retry returns focus to search before the person releases Enter.
  if (event.key === "Enter" && event.repeat) {
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (event.shiftKey || event.ctrlKey || event.metaKey) return;
  const popup = event.currentTarget.closest("[data-part=agent-popup]");
  const towardRail = event.currentTarget.matches(":dir(rtl)") ? "ArrowRight" : "ArrowLeft";
  if (event.altKey && event.key === "ArrowDown") {
    if (!event.repeat) popup?.querySelector<HTMLElement>("[data-highlighted] + button")?.click();
  } else if (
    event.altKey ? event.key === "ArrowUp" : !event.target.value && event.key === towardRail
  ) {
    popup?.querySelector<HTMLElement>("[role=toolbar] [aria-pressed=true]")?.focus();
  } else if (event.key === "Escape") {
    close();
  } else return;
  event.preventDefault();
  event.stopPropagation();
}

function FavoriteStatus({
  browser,
  searching,
}: {
  readonly browser: ModelBrowser;
  readonly searching: boolean;
}) {
  const { t } = useTranslation();
  const { favorites, retained } = browser;
  const missing =
    browser.view === "favorites" &&
    !searching &&
    browser.status === undefined &&
    !browser.directStatus.checkingCodex &&
    retained.length < favorites.entries.length;
  return (
    <>
      {favorites.error ? (
        <p role="alert" className="px-2 text-small text-danger">
          {favorites.unreadable ? t("composer.favoriteReadError") : t("composer.favoriteError")}
        </p>
      ) : null}
      {favorites.unreadable ? (
        <Button size="small" className="mx-2 px-1!" onClick={favorites.retry}>
          {t("composer.retryFavorites")}
        </Button>
      ) : null}
      {missing ? (
        <Button
          size="small"
          className="mx-2 h-auto! min-h-8 px-1! text-start"
          onClick={() => {
            browser.browse("favorites");
            favorites.change(() => retained);
          }}
        >
          {t("composer.removeMissing")}
        </Button>
      ) : null}
    </>
  );
}

function EmptyModels({
  browser,
  searching,
}: {
  readonly browser: ModelBrowser;
  readonly searching: boolean;
}) {
  const { t } = useTranslation();
  const saved = browser.view === "favorites" && !searching;
  const own =
    browser.view !== "all" && browser.view !== "favorites" && !isCodexSource(browser.view);
  if (!searching && own) return null;
  if (saved && browser.status !== undefined) return null;
  const empty = browser.favorites.entries.length
    ? t("composer.missingFavorites")
    : t("composer.noFavorites");
  if (saved && browser.allUnavailable)
    return <p className="px-2 py-1.5 text-small text-ink-muted">{empty}</p>;
  return (
    <Combobox.Empty className="px-2 py-1.5 text-small text-ink-muted empty:hidden">
      {saved ? empty : pickerWords(t).none}
    </Combobox.Empty>
  );
}

/** The accounts and the models, under a box that narrows both. A pick keeps the picker open. */
export function AgentList(props: AgentListProps) {
  const { t } = useTranslation();
  const list = useVisible(props);
  const { groups, chosen, browser, status } = list;
  const { revision, highlight } = useModelHighlight(
    browser.view,
    props.search.query,
    props.searchRef,
  );
  const pick = usePick(props);
  const rows = usePickedInSight(browser.status, list.searching);
  const select = (id: string) => {
    browser.browse(id);
    props.search.setQuery("");
    props.searchRef.current?.focus();
  };
  useJumps(list, select, pick);

  return (
    <>
      <ProviderRail marks={props.marks} browser={browser} select={select} close={props.onClose} />
      <Combobox.Root
        key={revision}
        onItemHighlighted={highlight}
        inline
        open
        multiple
        items={groups}
        value={chosen}
        onValueChange={(next: Item[], details) => {
          // Keep the search available for another try until the provider accepts the choice.
          if (props.search.query) details.cancel();
          pick(pickedOf(chosen, next));
        }}
        inputValue={props.search.query}
        onInputValueChange={props.search.setQuery}
        autoHighlight
        isItemEqualToValue={(item: Item, value: Item) => item.key === value.key}
        itemToStringLabel={(item: Item) => item.label}
        filter={null}
      >
        <div
          ref={rows}
          data-part="agent-models"
          onKeyDownCapture={(event) => searchKeys(event, props.onClose)}
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto p-1"
        >
          <SearchBox
            query={props.search.query}
            words={pickerWords(t)}
            takeTyped={props.search.takeTyped}
            inputRef={props.searchRef}
          />
          {status === "loading" ? null : <EmptyModels {...list} />}
          <Groups {...list} />
          <ModelsStatus {...list} close={props.onClose} />
          <FavoriteStatus {...list} />
        </div>
      </Combobox.Root>
    </>
  );
}
