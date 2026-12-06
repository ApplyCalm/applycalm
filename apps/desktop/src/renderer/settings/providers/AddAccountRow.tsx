import { FolderOpen, Plus } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, TextField } from "@applycalm/ui";
import type { CodexAccountAdd } from "../../../shared/settings.ts";
import { SettingsRow } from "./SettingsRow.tsx";

// A quiet button that is off looks sunken, so it does not read as one the person can press.
const OFF = "disabled:bg-sunken disabled:text-ink-muted";

export type AddOutcome = "added" | "noFolder" | "inData";

interface AccountsRowProps {
  /** Adds the account. The page then shows it, so the person can sign in there. */
  readonly onAdd: (request: CodexAccountAdd) => Promise<AddOutcome>;
  /** A Codex home folder the person picks, or undefined when they cancel. */
  readonly onBrowseHome: () => Promise<string | undefined>;
  readonly disabled: boolean;
}

/** Codex accounts beside this one, as T3 Code's Add account: a name, and a home or none. */
export function AccountsRow(props: AccountsRowProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const control = open ? undefined : (
    <Button
      size="small"
      icon={Plus}
      disabled={props.disabled}
      className={OFF}
      onClick={() => setOpen(true)}
    >
      {t("settings.providers.addAccount")}
    </Button>
  );
  return (
    <SettingsRow
      title={t("settings.providers.accountsRow")}
      description={t("settings.providers.accountsHelp")}
      control={control}
      part="codex-accounts"
    >
      {open ? <AddAccountForm {...props} onClose={() => setOpen(false)} /> : null}
    </SettingsRow>
  );
}

type Problem = "none" | "noFolder" | "inData" | "failed";

type FormProps = AccountsRowProps & { readonly onClose: () => void };

/** The form's name, its home folder, what went wrong, and its Add and Browse. */
function useAddForm({ onAdd, onBrowseHome, onClose }: FormProps) {
  const [name, setName] = useState("");
  // `picked` counts the folders Browse filled in, so the field shows each one.
  const [home, setHome] = useState({ text: "", picked: 0 });
  const [problem, setProblem] = useState<Problem>("none");
  const [adding, setAdding] = useState(false);
  const add = async () => {
    setAdding(true);
    const named = home.text.trim();
    try {
      const outcome = await onAdd({ name: name.trim(), ...(named === "" ? {} : { home: named }) });
      if (outcome === "added") onClose();
      else setProblem(outcome);
    } catch (error: unknown) {
      // The person sees that no account was added. The cause goes to the developer console.
      console.error(error);
      setProblem("failed");
    } finally {
      setAdding(false);
    }
  };
  const browse = async () => {
    const path = await onBrowseHome();
    if (path === undefined) return;
    setHome((current) => ({ text: path, picked: current.picked + 1 }));
    setProblem("none");
  };
  const typeHome = (typed: string) => {
    setHome((current) => ({ ...current, text: typed }));
    setProblem("none");
  };
  return { name, setName, home, typeHome, problem, adding, add, browse };
}

function AddAccountForm(props: FormProps) {
  const { t } = useTranslation();
  const { name, setName, home, typeHome, problem, adding, add, browse } = useAddForm(props);
  const off = props.disabled || adding;
  const { onClose } = props;
  return (
    <div className="flex flex-col gap-3" data-part="add-account-form">
      <TextField
        label={t("settings.providers.accountNameLabel")}
        defaultValue=""
        name="codex-account-new-name"
        onChange={setName}
        disabled={off}
      />
      <TextField
        key={home.picked}
        label={t("settings.providers.accountHomeLabel")}
        description={t("settings.providers.accountHomeHelp")}
        defaultValue={home.text}
        name="codex-account-home"
        error={
          problem === "noFolder"
            ? t("settings.providers.noFolder")
            : problem === "inData"
              ? t("settings.providers.homeInData")
              : undefined
        }
        onChange={typeHome}
        disabled={off}
      />
      {problem === "failed" ? (
        <p role="alert" className="text-small text-danger">
          {t("settings.providers.addFailed")}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          kind="main"
          size="small"
          disabled={off || name.trim() === ""}
          onClick={() => void add()}
        >
          {t("settings.providers.addAccount")}
        </Button>
        <Button
          size="small"
          icon={FolderOpen}
          disabled={off}
          className={OFF}
          onClick={() => void browse()}
        >
          {t("settings.providers.browsePath")}
        </Button>
        <Button size="small" disabled={adding} className={OFF} onClick={onClose}>
          {t("settings.providers.cancelAdd")}
        </Button>
      </div>
    </div>
  );
}
