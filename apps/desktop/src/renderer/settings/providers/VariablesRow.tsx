import type { TFunction } from "i18next";
import { Lock, LockOpen, Plus, X } from "lucide-react";
import { type FocusEvent, type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ConfirmDialog, DraftField, IconButton } from "@applycalm/ui";
import type { ToolCheck } from "../../../shared/tool-calls.ts";
import type { SavedVariable } from "../../../shared/tool-setup.ts";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";
import type { ToolSetupProps } from "./ToolSetupRows.tsx";
import { keyOfSetup, namedSetup, type ToolKept } from "./use-tool-setup.ts";
import {
  changed,
  hasSavedSecret,
  following,
  holds,
  isNewSecret,
  isShut,
  issuesOf,
  kept,
  leftRow,
  newRow,
  putBack,
  type Removed,
  removed,
  type RowIssue,
  rowsOf,
  sameVariables,
  stillSaved,
  toSave,
  type VariableRow,
  waitsForValue,
} from "./variable-rows.ts";

type Rows = readonly VariableRow[];
const NONE: readonly SavedVariable[] = [];
const MOST = 100;

/**
 * The rows as the person edits them. What another control saves, as Reset does, takes their place
 * once no change of theirs is still on its way.
 */
function useRows(props: ToolSetupProps, encrypts: boolean) {
  const { setups } = props;
  const saved = setups.of(keyOfSetup(props)).variables ?? NONE;
  const [rows, setRows] = useState<Rows>(() => rowsOf(saved));
  const [seen, setSeen] = useState(saved);
  const [saving, count] = useState(0);
  const [answer, setAnswer] = useState<ToolKept>("saved");
  const insideRef = useRef<string>(undefined);
  const goneRef = useRef<readonly Removed[]>([]);
  const wayRef = useRef(0);
  if (saving === 0 && !sameVariables(seen, saved)) {
    setSeen(saved);
    setRows((before) => following(before, saved));
  }
  /** Saves what of `next` can be saved, with `goes` the rows it no longer holds. */
  const edit = async (next: Rows, goes: readonly Removed[] = []) => {
    setRows(next);
    if (saving === 0 && answer === "saved" && holds(next, saved, { encrypts })) return;
    const sent = toSave(next, { encrypts });
    goneRef.current = [...goneRef.current, ...goes];
    wayRef.current += 1;
    count((many) => many + 1);
    const became = await setups.change({
      ...namedSetup(props),
      variables: sent.map(({ variable }) => variable),
    });
    setAnswer(became);
    if (became === "saved") {
      goneRef.current = stillSaved(goneRef.current, sent);
      setRows((now) => kept(now, sent, insideRef.current));
    }
    wayRef.current -= 1;
    // A variable that is still saved comes back, as it would act on with no row to say so. It waits
    // for the last save, which can still take it out.
    if (wayRef.current === 0) {
      const back = goneRef.current;
      goneRef.current = [];
      setRows((now) => putBack(now, back));
    }
    count((many) => many - 1);
  };
  const remove = (id: string) =>
    edit(
      rows.filter((row) => row.id !== id),
      removed(rows, id),
    );
  const moved = (row: string, inside: boolean) => {
    insideRef.current = inside ? row : undefined;
    if (!inside) setRows((now) => leftRow(now, row));
  };
  return { rows, issues: issuesOf(rows, { encrypts }), answer, edit, remove, moved };
}

interface VariableItemProps {
  readonly row: VariableRow;
  readonly number: number;
  /** What is wrong with its name, or with the value saved for it, and what it still waits for. */
  readonly nameFault: string | undefined;
  readonly valueFault: string | undefined;
  readonly valueNote: string | undefined;
  readonly added: boolean;
  readonly disabled: boolean;
  readonly onEdit: (row: VariableRow) => void;
  /** The focus came into the row, or went out of it. */
  readonly onMoved: (inside: boolean) => void;
  readonly onRemove: () => void;
}

/** What a variable's controls are called: by its name, or by its number until it has one. */
function namesOf(t: TFunction, name: string, number: number) {
  return name === ""
    ? {
        value: t("settings.providers.own.variableValue", { number }),
        lock: t("settings.providers.own.lockNumber", { number }),
        remove: t("settings.providers.own.removeNumber", { number }),
      }
    : {
        value: t("settings.providers.own.valueOf", { name }),
        lock: t("settings.providers.own.lock", { name }),
        remove: t("settings.providers.own.removeVariable", { name }),
      };
}

interface LockButtonProps extends Pick<VariableItemProps, "row" | "disabled"> {
  readonly name: string;
  readonly shut: boolean;
  readonly onPress: () => void;
}

/** Pressed, the value is kept encrypted. A saved one stays so until it is typed again. */
function LockButton({ row, name, shut, disabled, onPress }: LockButtonProps) {
  return (
    <IconButton
      icon={row.sensitive ? Lock : LockOpen}
      name={name}
      aria-pressed={row.sensitive}
      disabled={disabled}
      aria-disabled={shut}
      className="aria-disabled:text-line-strong aria-disabled:hover:bg-transparent"
      onClick={() => {
        if (!isShut(row)) onPress();
      }}
    />
  );
}

/**
 * Whether a row's name and lock are shut. They open with the first letter of a new value, which the
 * field keeps as the focus leaves it, and shut again once the focus leaves the row.
 */
function useShut({ row, onMoved }: Pick<VariableItemProps, "row" | "onMoved">) {
  const [typing, setTyping] = useState(false);
  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    setTyping(false);
    onMoved(false);
  };
  return {
    shut: isShut(row) && !typing,
    onType: (text: string) => setTyping(text !== ""),
    focus: { onFocus: () => onMoved(true), onBlur },
  };
}

/** One variable: its name with Remove, and its value with the lock, as T3 Code's. */
function VariableItem(props: VariableItemProps) {
  const { row, number, disabled, onEdit } = props;
  const { t } = useTranslation();
  const { shut, onType, focus } = useShut(props);
  const names = namesOf(t, row.name, number);
  const edited = (patch: Parameters<typeof changed>[1]) => {
    onEdit(changed(row, patch));
    return Promise.resolve(true);
  };
  return (
    <li
      className="flex flex-col gap-2 border-t border-line pt-3 first:border-t-0 first:pt-0"
      data-part="variable"
      data-unsaved={props.valueNote === undefined ? undefined : ""}
      {...focus}
    >
      <DraftField
        label={t("settings.providers.own.variableName", { number })}
        quietLabel
        value={row.name}
        placeholder={t("settings.providers.own.namePlaceholder")}
        onCommit={(next) => edited({ name: next.trim() })}
        error={props.nameFault}
        disabled={disabled}
        fixed={shut}
        focused={props.added}
        maxLength={128}
        beside={
          <IconButton icon={X} name={names.remove} disabled={disabled} onClick={props.onRemove} />
        }
      />
      <DraftField
        label={names.value}
        quietLabel
        secret={row.sensitive}
        value={row.value}
        placeholder={
          isShut(row) && props.valueFault === undefined
            ? t("settings.providers.own.valueKept")
            : t("settings.providers.own.valuePlaceholder")
        }
        onCommit={(value) => edited({ value })}
        onType={onType}
        error={props.valueFault}
        description={props.valueNote}
        disabled={disabled}
        maxLength={32_768}
        beside={
          <LockButton
            row={row}
            shut={shut}
            name={names.lock}
            disabled={disabled}
            onPress={() => void edited({ sensitive: !row.sensitive })}
          />
        }
      />
    </li>
  );
}

function nameFault(t: TFunction, issue: RowIssue | undefined): string | undefined {
  if (issue === undefined) return undefined;
  return {
    name: t("settings.providers.own.nameIssue"),
    twice: t("settings.providers.own.nameTwice"),
    taken: t("settings.providers.own.nameTaken"),
  }[issue];
}

interface FootProps {
  readonly rows: Rows;
  readonly answer: ToolKept;
  readonly encrypts: boolean;
}

/** What becomes of a locked value, and that the last change was not kept. */
function Foot({ rows, answer, encrypts }: FootProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1 text-small text-ink-muted">
      <p>
        {encrypts ? t("settings.providers.own.lockHelp") : t("settings.providers.own.noEncryption")}
      </p>
      {rows.some(isShut) ? <p>{t("settings.providers.own.keptHelp")}</p> : null}
      {answer === "failed" ? (
        <p role="alert" className="text-danger">
          {t("settings.saveFailed")}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Removes a row, after a question when a locked value that nobody can read back goes with it.
 * `nextFocus` takes the focus once the row and its button are gone.
 */
function useRemoval(
  onRemove: (row: VariableRow) => void,
  nextFocus: RefObject<HTMLButtonElement | null>,
) {
  const { t } = useTranslation();
  const [asked, setAsked] = useState<VariableRow>();
  const [open, setOpen] = useState(false);
  const goneRef = useRef(false);
  const ask = (row: VariableRow) => {
    if (hasSavedSecret(row)) {
      goneRef.current = false;
      setAsked(row);
      return setOpen(true);
    }
    onRemove(row);
    nextFocus.current?.focus();
  };
  const question =
    asked === undefined ? null : (
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        finalFocus={() => (goneRef.current ? nextFocus.current : null) ?? true}
        title={t("remove.title", { name: asked.was?.name ?? asked.name })}
        confirm={t("remove.confirm")}
        cancel={t("remove.cancel")}
        onConfirm={() => {
          goneRef.current = true;
          setOpen(false);
          onRemove(asked);
        }}
      >
        <p>{t("settings.providers.own.removeLocked")}</p>
      </ConfirmDialog>
    );
  return { ask, question };
}

/** What is wrong with the value saved for a row, or keeps the one typed from being saved. */
function valueFault(
  t: TFunction,
  row: VariableRow,
  check: ToolCheck | undefined,
  answer: ToolKept,
): string | undefined {
  if (isShut(row) && check?.unreadable.includes(row.name) === true)
    return t("settings.providers.own.unreadable");
  return isNewSecret(row) && (check?.encrypts === false || answer === "noEncryption")
    ? t("settings.providers.own.notStored")
    : undefined;
}

/** Says that a field saves as the person leaves it only where it does. */
function helpWords(t: TFunction, { id, setups }: ToolSetupProps): string {
  const name = providerName(t, id);
  return setups.waits
    ? t("settings.providers.own.variablesUse", { name })
    : t("settings.providers.own.variablesHelp", { name });
}

/** The environment variables the tool starts with, over the computer's own. */
export function VariablesRow(props: ToolSetupProps & { readonly check: ToolCheck | undefined }) {
  const { disabled, check } = props;
  const { t } = useTranslation();
  const encrypts = check?.encrypts !== false;
  const { rows, issues, answer, edit, remove, moved } = useRows(props, encrypts);
  const [added, setAdded] = useState<string>();
  const addRef = useRef<HTMLButtonElement>(null);
  const removal = useRemoval((row) => void remove(row.id), addRef);
  const add = () => {
    const row = newRow();
    setAdded(row.id);
    void edit([...rows, row]);
  };
  return (
    <SettingsRow
      title={t("settings.providers.own.variablesRow")}
      description={helpWords(t, props)}
      control={
        <Button
          ref={addRef}
          size="small"
          icon={Plus}
          disabled={disabled || rows.length >= MOST}
          className="disabled:bg-sunken disabled:text-ink-muted"
          onClick={add}
        >
          {t("settings.providers.own.addVariable")}
        </Button>
      }
      part="tool-variables"
    >
      {rows.length === 0 ? null : (
        <>
          <ul className="flex flex-col gap-3">
            {rows.map((row, index) => (
              <VariableItem
                key={row.id}
                row={row}
                number={index + 1}
                nameFault={nameFault(t, issues.get(row.id))}
                valueFault={valueFault(t, row, check, answer)}
                valueNote={
                  waitsForValue(row) ? t("settings.providers.own.valueMissing") : undefined
                }
                added={row.id === added}
                disabled={disabled}
                onEdit={(next) => void edit(rows.map((each) => (each.id === row.id ? next : each)))}
                onMoved={(inside) => moved(row.id, inside)}
                onRemove={() => removal.ask(row)}
              />
            ))}
          </ul>
          <Foot rows={rows} answer={answer} encrypts={encrypts} />
        </>
      )}
      {removal.question}
    </SettingsRow>
  );
}
