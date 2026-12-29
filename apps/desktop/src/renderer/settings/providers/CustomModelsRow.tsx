// The models the person types for one setup, which the provider's own list lacks, as T3 Code's "Add
// custom model": a field that adds one, and a row for each with its name and Remove.
import type { TFunction } from "i18next";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { type FormEvent, use, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, IconButton, TextField } from "@applycalm/ui";
import {
  type CustomModel,
  MODEL_LENGTH,
  type ModelFault,
  modelFault,
  modelIn,
  renamed,
  typedName,
} from "../../../shared/custom-models.ts";
import type { ProviderId } from "../../../shared/providers.ts";
import { calledIn, withoutModel } from "../../custom-models.ts";
import { editsInTurn } from "./edits-in-turn.ts";
import { knownModels, useKnownProviders } from "../../known-providers.ts";
import { MenuModelsContext } from "../../menu-models.ts";
import { useFavorites, withoutFavorite } from "../../workspace/model-favorites.ts";
import { entrySource } from "../../workspace/sources.ts";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";
import type { ToolSetupProps } from "./ToolSetupRows.tsx";
import { keyOfSetup, namedSetup } from "./use-tool-setup.ts";

type Custom = readonly CustomModel[];
const NONE: Custom = [];
const OFF = "aria-disabled:text-line-strong aria-disabled:hover:bg-transparent";

const isDirect = (id: ProviderId) => id === "pi" || id === "opencode";

function faultWords(t: TFunction, id: ProviderId, fault: ModelFault | undefined) {
  if (fault === undefined) return undefined;
  return {
    empty: t("settings.customModels.empty"),
    unusable: isDirect(id)
      ? t("settings.customModels.unusableDirect")
      : t("settings.customModels.unusable"),
    listed: t("settings.customModels.listed"),
    saved: t("settings.customModels.saved"),
    full: t("settings.customModels.full"),
  }[fault];
}

interface AddFormProps {
  readonly id: ProviderId;
  readonly disabled: boolean;
  readonly faultOf: (text: string) => ModelFault | undefined;
  /** Adds the model. Answers whether it was kept. */
  readonly onAdd: (text: string) => Promise<boolean>;
}

/** The field for a model's name. It empties and keeps the focus once the model is added. */
function AddForm({ id, disabled, faultOf, onAdd }: AddFormProps) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const typedRef = useRef(text);
  const [fault, setFault] = useState<ModelFault>();
  const [added, count] = useState(0);
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || disabled) return;
    const wrong = faultOf(text);
    setFault(wrong);
    if (wrong !== undefined) return;
    setBusy(true);
    const kept = await onAdd(text);
    setBusy(false);
    // What the person typed while the model was saved stays, as it may be the next one.
    if (!kept || typedRef.current !== text) return;
    typedRef.current = "";
    setText("");
    count((many) => many + 1);
  };
  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <TextField
        key={added}
        focused={added > 0}
        label={t("settings.customModels.field")}
        defaultValue=""
        {...(isDirect(id) ? { description: t("settings.customModels.direct") } : {})}
        error={faultWords(t, id, fault)}
        onChange={(next) => {
          typedRef.current = next;
          setText(next);
          setFault(undefined);
        }}
        maxLength={MODEL_LENGTH}
        disabled={disabled}
        beside={
          <Button
            type="submit"
            icon={Plus}
            disabled={disabled}
            className="disabled:bg-sunken disabled:text-ink-muted"
          >
            {t("settings.customModels.add")}
          </Button>
        }
      />
    </form>
  );
}

interface NameFormProps {
  readonly name: string;
  readonly onSave: (name: string) => void;
  readonly onCancel: () => void;
}

/** A model's display name. Enter saves it and Escape leaves it, as in T3 Code's editor. */
function NameForm({ name, onSave, onCancel }: NameFormProps) {
  const { t } = useTranslation();
  const [text, setText] = useState(name);
  return (
    <form
      className="flex flex-col gap-2 px-3 pt-2 pb-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(text);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.stopPropagation();
        onCancel();
      }}
    >
      <TextField
        focused
        label={t("settings.customModels.name")}
        defaultValue={name}
        onChange={setText}
        maxLength={MODEL_LENGTH}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="small" kind="main">
          {t("settings.customModels.save")}
        </Button>
        <Button size="small" onClick={onCancel}>
          {t("settings.customModels.cancel")}
        </Button>
      </div>
    </form>
  );
}

interface ModelItemProps {
  readonly model: string;
  readonly called: string;
  /** Whether new applications start with it, so it can't go yet. */
  readonly starts: boolean;
  readonly disabled: boolean;
  readonly onName: (name: string) => Promise<unknown>;
  readonly onRemove: () => void;
}

function ModelItem({ model, called, starts, disabled, onName, onRemove }: ModelItemProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const pencil = useRef<HTMLButtonElement>(null);
  const why = starts ? t("settings.customModels.startsWhy") : undefined;
  const close = () => {
    setOpen(false);
    pencil.current?.focus();
  };
  return (
    <li data-model={model}>
      <div className="flex items-center gap-2 px-3 py-1">
        <div className="min-w-0 flex-1">
          <bdi className="wrap-anywhere">{called}</bdi>
          {called === model ? null : (
            // An inline bdi, so the line starts where the name above it does in Arabic too.
            <p className="text-meta text-ink-muted">
              <bdi dir="ltr" className="wrap-anywhere">
                {model}
              </bdi>
            </p>
          )}
          {why === undefined ? null : <p className="text-meta text-ink-muted">{why}</p>}
        </div>
        <IconButton
          ref={pencil}
          icon={Pencil}
          name={t("settings.customModels.edit", { model: called })}
          aria-expanded={open}
          disabled={disabled}
          onClick={() => setOpen(!open)}
        />
        {open ? null : (
          <IconButton
            icon={Trash2}
            name={t("settings.customModels.remove", { model: called })}
            disabled={disabled}
            aria-disabled={starts}
            title={why}
            className={OFF}
            onClick={() => {
              if (!starts) onRemove();
            }}
          />
        )}
      </div>
      {open ? (
        <NameForm
          name={called}
          onCancel={close}
          onSave={(name) => {
            close();
            void onName(name);
          }}
        />
      ) : null}
    </li>
  );
}

/** The saved models, and the save of a change to them, made to the list the one before left. */
function useCustom(props: ToolSetupProps) {
  const { setups } = props;
  const custom = setups.of(keyOfSetup(props)).models ?? NONE;
  const [failed, setFailed] = useState(false);
  const [edits] = useState(() => editsInTurn(custom));
  useLayoutEffect(() => edits.read(custom), [edits, custom]);
  const save = async (change: (models: Custom) => Custom): Promise<boolean> => {
    const kept = await edits.make(
      change,
      async (models) => (await setups.change({ ...namedSetup(props), models })) === "saved",
    );
    setFailed(!kept);
    return kept;
  };
  return { custom, failed, save };
}

/** Takes a removed model out of the favorites and the menu's order, as T3 Code does. */
function useForget({ id, account }: ToolSetupProps) {
  const { change } = use(MenuModelsContext);
  const favorites = useFavorites();
  const source = account ?? entrySource(id);
  return (model: string) => {
    if (favorites.has({ source, model }))
      favorites.change((now) => withoutFavorite(now, { source, model }));
    void change(entrySource(id), (entry) => withoutModel(entry, model));
  };
}

/** Gives the focus to the add field once a removed row took the focused button with it. */
function useFocusAfter(count: number) {
  const row = useRef<HTMLDivElement>(null);
  const before = useRef(count);
  useLayoutEffect(() => {
    if (count < before.current && document.activeElement === document.body)
      row.current?.querySelector<HTMLElement>("form input")?.focus();
    before.current = count;
  }, [count]);
  return row;
}

/** Adds a model and removes one, with the words read aloud once each is done. */
function useEdits(props: ToolSetupProps, { save }: Pick<ReturnType<typeof useCustom>, "save">) {
  const { t } = useTranslation();
  const forget = useForget(props);
  const [said, say] = useState("");
  const add = async (text: string) => {
    const kept = await save((now) => [...now, { id: modelIn(props.id, text) }]);
    if (kept) say(t("settings.customModels.added", { model: text.trim() }));
    return kept;
  };
  const remove = async (model: CustomModel) => {
    if (!(await save((now) => now.filter((one) => one.id !== model.id)))) return;
    forget(model.id);
    say(t("settings.customModels.removed", { model: calledIn(keyOfSetup(props), model) }));
  };
  return { add, remove, said };
}

interface CustomModelsRowProps extends ToolSetupProps {
  /** The model new applications start with, when it is this setup's. */
  readonly chosen: string | undefined;
}

export function CustomModelsRow(props: CustomModelsRowProps) {
  const { id, disabled, chosen } = props;
  const { t } = useTranslation();
  const key = keyOfSetup(props);
  const listed = knownModels(useKnownProviders(), key);
  const saved = useCustom(props);
  const { custom, failed, save } = saved;
  const { add, remove, said } = useEdits(props, saved);
  const row = useFocusAfter(custom.length);
  return (
    <SettingsRow
      title={t("settings.customModels.title")}
      description={t("settings.customModels.help", { name: providerName(t, id) })}
      part="custom-models"
    >
      <div ref={row} className="flex flex-col gap-3">
        {custom.length === 0 ? null : (
          <ul
            aria-label={t("settings.customModels.title")}
            className="divide-y divide-line rounded-control border border-line"
          >
            {custom.map((model) => (
              <ModelItem
                key={model.id}
                model={typedName(id, model.id)}
                called={calledIn(key, model)}
                starts={model.id === chosen}
                disabled={disabled}
                onName={(name) => save((now) => renamed(id, now, model.id, name))}
                onRemove={() => void remove(model)}
              />
            ))}
          </ul>
        )}
        <AddForm
          id={id}
          disabled={disabled}
          faultOf={(text) => modelFault(id, text, { listed, custom })}
          onAdd={add}
        />
        {failed ? (
          <p role="alert" className="text-small text-danger">
            {t("settings.saveFailed")}
          </p>
        ) : null}
        <span role="status" className="sr-only">
          {said}
        </span>
      </div>
    </SettingsRow>
  );
}
