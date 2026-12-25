import type { TFunction } from "i18next";
import { Lock, LockOpen, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, DraftField, IconButton } from "@applycalm/ui";
import type { ToolCheck } from "../../../shared/tool-calls.ts";
import type { SavedVariable } from "../../../shared/tool-setup.ts";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";
import type { ToolSetupProps } from "./ToolSetupRows.tsx";
import type { ToolKept } from "./use-tool-setup.ts";
import {
  changed,
  holds,
  isShut,
  issueOf,
  kept,
  newRow,
  rowsOf,
  sameVariables,
  savedBy,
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
function useRows({ id, setups }: ToolSetupProps) {
  const saved = setups.of(id).variables ?? NONE;
  const [rows, setRows] = useState<Rows>(() => rowsOf(saved));
  const [seen, setSeen] = useState(saved);
  const [saving, count] = useState(0);
  const [answer, setAnswer] = useState<ToolKept>("saved");
  if (saving === 0 && !sameVariables(seen, saved)) {
    setSeen(saved);
    if (!holds(rows, saved)) setRows((before) => rowsOf(saved, before));
  }
  const edit = (next: Rows) => {
    setRows(next);
    const sent = savedBy(next);
    if (sent === undefined) return;
    if (saving === 0 && answer === "saved" && holds(next, saved)) return;
    const save = async () => {
      count((many) => many + 1);
      const became = await setups.change({ provider: id, variables: sent });
      setAnswer(became);
      if (became === "saved") setRows((now) => kept(now, sent));
      count((many) => many - 1);
    };
    void save();
  };
  return { rows, answer, edit };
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
  readonly onRemove: () => void;
}

interface LockButtonProps {
  readonly name: string;
  readonly locked: boolean;
  readonly disabled: boolean;
  readonly onTurn: () => void;
}

/** Whether the value is kept apart, encrypted. A saved one stays so until it is typed again. */
function LockButton({ name, locked, disabled, onTurn }: LockButtonProps) {
  const { t } = useTranslation();
  return (
    <IconButton
      icon={locked ? Lock : LockOpen}
      name={
        locked
          ? t("settings.providers.own.locked", { name })
          : t("settings.providers.own.unlocked", { name })
      }
      aria-pressed={locked}
      disabled={disabled}
      onClick={onTurn}
    />
  );
}

/** One variable: its name with Remove, and its value with the lock, as T3 Code's. */
function VariableItem(props: VariableItemProps) {
  const { row, number, disabled, onEdit } = props;
  const { t } = useTranslation();
  const name = row.name || String(number);
  const edited = (patch: Parameters<typeof changed>[1]) => {
    onEdit(changed(row, patch));
    return Promise.resolve(true);
  };
  return (
    <li
      className="flex flex-col gap-2 border-t border-line pt-3 first:border-t-0 first:pt-0"
      data-part="variable"
    >
      <DraftField
        label={t("settings.providers.own.variableName", { number })}
        quietLabel
        value={row.name}
        placeholder={t("settings.providers.own.namePlaceholder")}
        onCommit={(next) => edited({ name: next.trim() })}
        error={props.nameFault}
        disabled={disabled || isShut(row)}
        focused={props.added}
        maxLength={128}
        beside={
          <IconButton
            icon={X}
            name={t("settings.providers.own.removeVariable", { name })}
            disabled={disabled}
            onClick={props.onRemove}
          />
        }
      />
      <DraftField
        label={t("settings.providers.own.variableValue", { number })}
        quietLabel
        secret={row.sensitive}
        value={row.value}
        placeholder={
          isShut(row) && props.valueFault === undefined
            ? t("settings.providers.own.valueKept")
            : t("settings.providers.own.valuePlaceholder")
        }
        onCommit={(value) => edited({ value })}
        error={props.valueFault}
        description={props.valueNote}
        disabled={disabled}
        maxLength={32_768}
        beside={
          <LockButton
            name={name}
            locked={row.sensitive}
            disabled={disabled || isShut(row)}
            onTurn={() => void edited({ sensitive: !row.sensitive })}
          />
        }
      />
    </li>
  );
}

function nameFault(t: TFunction, row: VariableRow, rows: Rows): string | undefined {
  const issue = issueOf(row, rows);
  if (issue === undefined) return undefined;
  return issue === "name"
    ? t("settings.providers.own.nameIssue")
    : t("settings.providers.own.nameTwice");
}

interface FootProps {
  readonly rows: Rows;
  readonly answer: ToolKept;
  readonly encrypts: boolean;
}

/** What becomes of a locked value, and whether the last change was kept. */
function Foot({ rows, answer, encrypts }: FootProps) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1 text-small text-ink-muted">
      <p>
        {encrypts ? t("settings.providers.own.lockHelp") : t("settings.providers.own.noEncryption")}
      </p>
      {rows.some(isShut) ? <p>{t("settings.providers.own.keptHelp")}</p> : null}
      {answer === "saved" ? null : (
        <p role="alert" className="text-danger">
          {answer === "noEncryption"
            ? t("settings.providers.own.notStored")
            : t("settings.saveFailed")}
        </p>
      )}
    </div>
  );
}

/** The environment variables the tool starts with, over the computer's own. */
export function VariablesRow(props: ToolSetupProps & { readonly check: ToolCheck | undefined }) {
  const { id, disabled, check } = props;
  const { t } = useTranslation();
  const { rows, answer, edit } = useRows(props);
  const [added, setAdded] = useState<string>();
  const addRef = useRef<HTMLButtonElement>(null);
  const isUnreadable = (row: VariableRow) =>
    isShut(row) && check?.unreadable.includes(row.name) === true;
  const add = () => {
    const row = newRow();
    setAdded(row.id);
    edit([...rows, row]);
  };
  return (
    <SettingsRow
      title={t("settings.providers.own.variablesRow")}
      description={t("settings.providers.own.variablesHelp", { name: providerName(t, id) })}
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
                nameFault={nameFault(t, row, rows)}
                valueFault={isUnreadable(row) ? t("settings.providers.own.unreadable") : undefined}
                valueNote={
                  waitsForValue(row) ? t("settings.providers.own.valueMissing") : undefined
                }
                added={row.id === added}
                disabled={disabled}
                onEdit={(next) => edit(rows.map((each) => (each.id === row.id ? next : each)))}
                onRemove={() => {
                  edit(rows.filter((each) => each.id !== row.id));
                  // Its button goes with the row, and the keyboard keeps its place.
                  addRef.current?.focus();
                }}
              />
            ))}
          </ul>
          <Foot rows={rows} answer={answer} encrypts={check?.encrypts !== false} />
        </>
      )}
    </SettingsRow>
  );
}
