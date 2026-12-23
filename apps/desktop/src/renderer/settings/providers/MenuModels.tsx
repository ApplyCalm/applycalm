// The agent menu's models of one provider, which the person hides and orders. Each row is T3 Code's
// model row: its name, a button to move it up and one to move it down, and a box that shows it.
import { Button, CheckboxField, IconButton, SearchField } from "@applycalm/ui";
import { ArrowDown, ArrowUp } from "lucide-react";
import { use, useId, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { inOrder, type MenuModels as Entry, moved } from "../../../shared/menu-models.ts";
import { count } from "../../format.ts";
import { useLocale } from "../../i18n.ts";
import { MenuModelsContext } from "../../menu-models.ts";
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
}

/**
 * Keeps the focus on the button that moved a row. The browser drops it when the row's own element
 * is the one that changes place, which comes only once the main process saved the new order.
 */
function useMoves(order: string) {
  const list = useRef<HTMLUListElement>(null);
  const pressed = useRef<{ readonly id: string; readonly step: Step; readonly from: string }>(
    undefined,
  );
  useLayoutEffect(() => {
    const last = pressed.current;
    if (last === undefined || last.from === order) return;
    pressed.current = undefined;
    const row = list.current?.querySelector(`[data-model="${CSS.escape(last.id)}"]`);
    row?.scrollIntoView({ block: "nearest" });
    row?.querySelector<HTMLElement>(`[data-step="${String(last.step)}"]`)?.focus();
  });
  const keep = (id: string, step: Step) => {
    pressed.current = { id, step, from: order };
  };
  return { list, keep };
}

interface RowProps {
  readonly model: Model;
  readonly ids: boolean;
  readonly shown: boolean;
  readonly only: boolean;
  readonly canMove: (step: Step) => boolean;
  readonly onShow: (shown: boolean) => void;
  readonly onMove: (step: Step) => void;
}

function ModelRow({ model, ids, shown, only, canMove, onShow, onMove }: RowProps) {
  const { t } = useTranslation();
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
      <div className="min-w-0 flex-1">
        <CheckboxField
          checked={shown}
          disabled={only}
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
}

/** The rows of the list in the person's order, and what the box and the arrows of one do. */
function useRows({ entry, models }: Pick<ListProps, "entry" | "models">) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { save } = use(MenuModelsContext);
  const [said, say] = useState("");
  const rows = inOrder(models, (model) => model.id, entry.order);
  const order = rows.map((model) => model.id);
  const { list, keep } = useMoves(order.join("\n"));
  const show = (model: string, shown: boolean) => {
    const others = entry.hidden.filter((hidden) => hidden !== model);
    save({ ...entry, hidden: shown ? others : [...others, model] });
  };
  const move = (model: Model, step: Step) => {
    const next = moved(order, model.id, step);
    keep(model.id, step);
    // A model the provider does not list now keeps its place for when it comes back.
    save({ ...entry, order: [...next, ...entry.order.filter((one) => !order.includes(one))] });
    const place = count(next.indexOf(model.id) + 1, locale);
    say(
      t("settings.menuModels.moved", { model: model.name, place, all: count(next.length, locale) }),
    );
  };
  const reset = () => save({ ...entry, hidden: [], order: [] });
  return { rows, order, list, said, show, move, reset };
}

/** The search field over a long list, and the rows whose name or id holds its words. */
function useSearched(rows: readonly Model[]) {
  const { t } = useTranslation();
  const [text, search] = useState("");
  const wanted = text.trim().toLowerCase();
  const field =
    rows.length > SEARCHED_OVER ? (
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

function ModelList({ id, entry, models, ids }: ListProps) {
  const { t } = useTranslation();
  const { rows, order, list, said, show, move, reset } = useRows({ entry, models });
  const { field, found, searching } = useSearched(rows);
  const visible = rows.filter((model) => !entry.hidden.includes(model.id));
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
            const shown = visible.includes(model);
            const at = order.indexOf(model.id);
            return (
              <ModelRow
                key={model.id}
                model={model}
                ids={ids}
                shown={shown}
                only={shown && visible.length === 1}
                canMove={(step) => !searching && order[at + step] !== undefined}
                onShow={(next) => show(model.id, next)}
                onMove={(step) => move(model, step)}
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

/** The row of a provider's page that opens the list. One model leaves nothing to hide or order. */
export function MenuModels({ source, models, ids = false }: MenuModelsProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { entries } = use(MenuModelsContext);
  const [open, setOpen] = useState(false);
  const list = useId();
  if (models.length < 2) return null;
  const entry = entries.find((one) => one.source === source) ?? { source, hidden: [], order: [] };
  const hidden = models.filter((model) => entry.hidden.includes(model.id)).length;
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
          {hidden === 0 ? null : (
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
      {open ? <ModelList id={list} entry={entry} models={models} ids={ids} /> : null}
    </SettingsRow>
  );
}
