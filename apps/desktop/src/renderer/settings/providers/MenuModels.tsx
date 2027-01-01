// The agent menu's models of one provider, which the person hides and orders. Each row is T3 Code's
// model row: its name, a button to move it up and one to move it down, and a box that shows it.
import { Button, CheckboxField, IconButton, SearchField } from "@applycalm/ui";
import { ArrowDown, ArrowUp } from "lucide-react";
import type { TFunction } from "i18next";
import { type ReactNode, use, useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  hiddenOf,
  inOrder,
  type MenuModels as Entry,
  withModel,
  withMove,
} from "../../../shared/menu-models.ts";
import { count } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { entryOf, MenuModelsContext, useAgentInUse } from "../../menu-models.ts";
import { type Stays, staysIn } from "../../workspace/in-menu.ts";
import { useFavorites } from "../../workspace/model-favorites.ts";
import { SettingsRow } from "./SettingsRow.tsx";

/** A longer list gets a search field, as T3 Code's does. */
const SEARCHED_OVER = 8;
const OFF = "aria-disabled:text-line-strong aria-disabled:hover:bg-transparent";

type Step = -1 | 1;

interface Model {
  readonly id: string;
  readonly name: string;
}

interface MenuModelsProps {
  readonly source: Entry["source"];
  /** The models the provider lists, in its own order. */
  readonly models: readonly Model[];
  /** Whether each row also shows the model's id, where two models can have one name. */
  readonly ids?: boolean;
  /** The model the provider runs when Settings names none. */
  readonly own?: string | null;
  /** Whether a new list is on its way. */
  readonly checking?: boolean;
}

/**
 * Keeps the focus on the button that moved a row. The browser drops it when the row's own element
 * is the one that changes place, which comes only once the main process saved the new order. Focus
 * the person has moved on since stays where it is.
 */
function useMoves(order: string) {
  const list = useRef<HTMLUListElement>(null);
  const pressed = useRef<{ readonly id: string; readonly step: Step }>(undefined);
  const drawn = useRef(order);
  useLayoutEffect(() => {
    if (drawn.current === order) return;
    drawn.current = order;
    const last = pressed.current;
    const row = last && list.current?.querySelector(`[data-model="${CSS.escape(last.id)}"]`);
    const { activeElement } = document;
    if (!row || (activeElement !== document.body && !row.contains(activeElement))) return;
    row.scrollIntoView({ block: "nearest" });
    row.querySelector<HTMLElement>(`[data-step="${String(last.step)}"]`)?.focus();
  });
  const keep = (id: string, step: Step) => {
    pressed.current = { id, step };
  };
  return { list, keep };
}

interface RowProps {
  readonly model: Model;
  readonly ids: boolean;
  readonly shown: boolean;
  /** Why the menu always lists it, which its box cannot change. */
  readonly stays: Stays | "last" | undefined;
  readonly canMove: (step: Step) => boolean;
  readonly onShow: (shown: boolean) => void;
  readonly onMove: (step: Step) => void;
}

/** What a row says of a model that stays: a word for its reason, and a sentence on hover. */
function staysWords(t: TFunction, stays: Stays | "last") {
  if (stays === "default")
    return { word: t("settings.menuModels.default"), why: t("settings.menuModels.defaultWhy") };
  if (stays === "inUse")
    return { word: t("settings.menuModels.inUse"), why: t("settings.menuModels.inUseWhy") };
  if (stays === "favorite")
    return { word: t("settings.menuModels.favorite"), why: t("settings.menuModels.favoriteWhy") };
  if (stays === "custom")
    return { word: t("settings.menuModels.custom"), why: t("settings.menuModels.customWhy") };
  return { word: undefined, why: t("settings.menuModels.lastWhy") };
}

function ModelRow({ model, ids, shown, stays, canMove, onShow, onMove }: RowProps) {
  const { t } = useTranslation();
  const said = useId();
  const words = stays === undefined ? undefined : staysWords(t, stays);
  const arrow = (step: Step) => (
    <IconButton
      icon={step < 0 ? ArrowUp : ArrowDown}
      name={
        step < 0
          ? t("settings.menuModels.up", { model: model.name })
          : t("settings.menuModels.down", { model: model.name })
      }
      data-step={step}
      className={OFF}
      aria-disabled={!canMove(step)}
      onClick={() => {
        if (canMove(step)) onMove(step);
      }}
    />
  );
  return (
    <li data-model={model.id} className="flex items-center gap-2 px-3 py-1">
      <div className="flex min-w-0 flex-1 items-center gap-2" title={words?.why}>
        <CheckboxField
          checked={shown}
          disabled={words !== undefined}
          describedBy={words === undefined ? undefined : said}
          onCheckedChange={onShow}
          label={
            <>
              <bdi className="wrap-anywhere">{model.name}</bdi>
              {ids ? (
                <bdi dir="ltr" className="block text-meta wrap-anywhere text-ink-muted">
                  {model.id}
                </bdi>
              ) : null}
            </>
          }
        />
        {words?.word === undefined ? null : (
          <span aria-hidden="true" className="ms-auto shrink-0 text-meta text-ink-muted">
            {words.word}
          </span>
        )}
        <span id={said} hidden>
          {words?.why}
        </span>
      </div>
      {arrow(-1)}
      {arrow(1)}
    </li>
  );
}

interface ListProps {
  readonly id: string;
  readonly entry: Entry;
  readonly models: readonly Model[];
  readonly ids: boolean;
  readonly stays: (model: string) => Stays | undefined;
}

/**
 * The rows of the list in the person's order, and what the box and the arrows of one do. Each
 * changes the entry as it is saved by then, so two presses at once both count.
 */
function useRows({ entry, models, stays }: Pick<ListProps, "entry" | "models" | "stays">) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { change } = use(MenuModelsContext);
  const { source } = entry;
  const [said, say] = useState("");
  const rows = inOrder(models, (model) => model.id, entry.order);
  const order = rows.map((model) => model.id);
  const { list, keep } = useMoves(order.join("\n"));
  const listed = models.map((model) => model.id);
  const show = (id: string, shown: boolean) =>
    void change(source, (latest) =>
      withModel(latest, listed, { id, shown }, (one) => stays(one) !== undefined),
    );
  const move = async ({ id, name }: Model, step: Step) => {
    keep(id, step);
    let place = 0;
    const kept = await change(source, (latest) => {
      const next = withMove(latest, listed, { id, step });
      place = inOrder(listed, (one) => one, next.order).indexOf(id) + 1;
      return next;
    });
    const all = count(listed.length, locale);
    if (kept)
      say(t("settings.menuModels.moved", { model: name, place: count(place, locale), all }));
  };
  const reset = () => void change(source, () => ({ source, hidden: [], order: [] }));
  return { rows, order, list, said, show, move, reset };
}

/** The search field over a long list, and the rows whose name or id holds its words. */
function useSearched(rows: readonly Model[]) {
  const { t } = useTranslation();
  const [text, search] = useState("");
  const long = rows.length > SEARCHED_OVER;
  // A list that got shorter has no field any more, so what was typed there goes with it.
  if (!long && text !== "") search("");
  const wanted = long ? text.trim().toLowerCase() : "";
  const field = long ? (
    <SearchField
      label={t("settings.menuModels.search")}
      placeholder={t("settings.menuModels.search")}
      value={text}
      onChange={search}
      maxLength={200}
    />
  ) : null;
  const found = rows.filter((model) => `${model.name}\n${model.id}`.toLowerCase().includes(wanted));
  return { field, found, searching: wanted !== "" };
}

function ModelList({ id, entry, models, ids, stays }: ListProps) {
  const { t } = useTranslation();
  const { rows, order, list, said, show, move, reset } = useRows({ entry, models, stays });
  const { field, found, searching } = useSearched(rows);
  const hidden = hiddenOf(order, entry, (model) => stays(model) !== undefined);
  const last = hidden.length + 1 === order.length;
  return (
    <div id={id} className="flex flex-col gap-3">
      {field}
      {found.length === 0 ? (
        <p role="status" className="text-small text-ink-muted">
          {t("picker.none")}
        </p>
      ) : (
        <ul
          ref={list}
          aria-label={t("settings.menuModels.title")}
          className="max-h-96 divide-y divide-line overflow-y-auto rounded-control border border-line"
        >
          {found.map((model) => {
            const shown = !hidden.includes(model.id);
            const at = order.indexOf(model.id);
            return (
              <ModelRow
                key={model.id}
                model={model}
                ids={ids}
                shown={shown}
                stays={stays(model.id) ?? (shown && last ? "last" : undefined)}
                canMove={(step) => !searching && order[at + step] !== undefined}
                onShow={(next) => show(model.id, next)}
                onMove={(step) => void move(model, step)}
              />
            );
          })}
        </ul>
      )}
      <Button size="small" className="self-start" onClick={reset}>
        {t("settings.menuModels.reset")}
      </Button>
      <span role="status" className="sr-only">
        {said}
      </span>
    </div>
  );
}

/** The one model a provider lists, which leaves nothing to hide or order. */
function OnlyModel({ model, waits }: { readonly model: Model; readonly waits: ReactNode }) {
  const { t } = useTranslation();
  const name = <bdi className="wrap-anywhere">{model.name}</bdi>;
  return (
    <SettingsRow
      part="menu-models"
      title={t("settings.providers.modelRow")}
      description={name}
      control={waits}
    />
  );
}

/** The row of a provider's page that opens the list, or that names its one model. */
export function MenuModels(props: MenuModelsProps) {
  const { source, models, ids: withIds = false, own, checking = false } = props;
  const { t } = useTranslation();
  const locale = useLocale();
  const { entries, defaults, isCustom } = use(MenuModelsContext);
  const agent = useAgentInUse();
  const favorites = useFavorites();
  const [open, setOpen] = useState(false);
  const list = useId();
  const waits = checking ? (
    <span className="text-small text-ink-muted">{t("settings.providers.checking")}</span>
  ) : undefined;
  const [first] = models;
  if (first === undefined) return null;
  if (models.length < 2) return <OnlyModel model={first} waits={waits} />;
  const entry = entryOf(entries, source);
  const why = staysIn(defaults, agent, favorites.entries, isCustom);
  const stays = (model: string) => why(source, model, model === own);
  const ids = models.map((model) => model.id);
  const hidden = hiddenOf(ids, entry, (model) => stays(model) !== undefined).length;
  const everyAccount = source === "codex";
  return (
    <SettingsRow
      part="menu-models"
      title={t("settings.menuModels.title")}
      description={
        everyAccount ? t("settings.menuModels.helpCodex") : t("settings.menuModels.help")
      }
      control={
        <>
          {waits !== undefined || hidden === 0 ? (
            waits
          ) : (
            <span className="text-small text-ink-muted">
              {t("settings.menuModels.hidden", { number: count(hidden, locale) })}
            </span>
          )}
          <Button
            size="small"
            aria-expanded={open}
            aria-controls={open ? list : undefined}
            onClick={() => setOpen(!open)}
          >
            {open ? t("settings.menuModels.done") : t("settings.menuModels.choose")}
          </Button>
        </>
      }
    >
      {open ? (
        <ModelList id={list} entry={entry} models={models} ids={withIds} stays={stays} />
      ) : null}
    </SettingsRow>
  );
}

interface NoModelsProps {
  readonly checking: boolean;
  readonly why: string;
  readonly retry: () => void;
}

/** In place of a menu with no models: that they are read now, or why there are none. */
export function NoModels({ checking, why, retry }: NoModelsProps) {
  const { t } = useTranslation();
  const title = t("settings.providers.modelRow");
  if (checking) return <SettingsRow title={title} description={t("settings.providers.checking")} />;
  return (
    <SettingsRow
      part="no-models"
      title={title}
      description={why}
      control={
        <Button size="small" onClick={retry}>
          {t("settings.providers.openCode.retry")}
        </Button>
      }
    />
  );
}
