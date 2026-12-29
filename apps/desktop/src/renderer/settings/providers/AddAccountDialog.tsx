import { FolderOpen } from "lucide-react";
import { type ReactNode, type RefObject, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Dialog, TextField } from "@applycalm/ui";
import type { CodexAccountAdd } from "../../../shared/settings.ts";
import { PLACE_MAX } from "../../../shared/tool-setup.ts";
import { useLocale } from "../../i18n.ts";
import { type AddOutcome, type AddProblem, isOfForm, problemWords } from "./add-problem.ts";

// A quiet button that is off looks sunken, so it does not read as one the person can press.
const OFF = "disabled:bg-sunken disabled:text-ink-muted";

interface AddAccountDialogProps {
  readonly open: boolean;
  /** Whether the dialog added its account, and so shows that account's sign-in. */
  readonly added: boolean;
  /** The added account's name, which is its title. */
  readonly name: string;
  /** Adds the account. The page then shows it behind the dialog, as T3 Code selects it. */
  readonly onAdd: (request: CodexAccountAdd) => Promise<AddOutcome>;
  readonly onAdded: (id: string) => void;
  /** A Codex home folder the person picks, or undefined when they cancel. */
  readonly onBrowseHome: () => Promise<string | undefined>;
  readonly onClose: () => void;
  /** The added account's status row, where its sign-in runs. */
  readonly setup: ReactNode;
  readonly focusAfter: RefObject<HTMLElement | null>;
}

/** The form's name, its home folder, what went wrong, and its Continue and Browse. */
function useAddForm(props: AddAccountDialogProps) {
  const { t } = useTranslation();
  const { onAdd, onAdded, onBrowseHome } = props;
  // As T3 Code's, the name starts filled in. Work, as the row's help names an account for work.
  const [name, setName] = useState(() => t("settings.providers.accountNameDefault"));
  // `picked` counts the folders Browse filled in, so the field shows each one.
  const [home, setHome] = useState({ text: "", picked: 0 });
  const [problem, setProblem] = useState<AddProblem>();
  // Beside `problem`, as the folder in the field can be wrong too.
  const [noWindow, setNoWindow] = useState(false);
  const [adding, setAdding] = useState(false);
  const add = async () => {
    setNoWindow(false);
    const named = home.text.trim();
    // Browse can pick a path the field would not take.
    if (named.length > PLACE_MAX) return setProblem("tooLong");
    setAdding(true);
    try {
      const outcome = await onAdd({ name: name.trim(), ...(named === "" ? {} : { home: named }) });
      if (typeof outcome === "string") setProblem(outcome);
      else onAdded(outcome.added);
    } catch (error: unknown) {
      // The person sees that no account was added. The cause goes to the developer console.
      console.error(error);
      setProblem("failed");
    } finally {
      setAdding(false);
    }
  };
  const browse = async () => {
    setNoWindow(false);
    let path;
    try {
      path = await onBrowseHome();
    } catch (error: unknown) {
      // The person sees that no window opened. The cause goes to the developer console.
      console.error(error);
      return setNoWindow(true);
    }
    if (path === undefined) return;
    const text = path;
    setProblem(undefined);
    setHome((current) => ({ text, picked: current.picked + 1 }));
  };
  const typeHome = (typed: string) => {
    setHome((current) => ({ ...current, text: typed }));
    setProblem(undefined);
    setNoWindow(false);
  };
  return { name, setName, home, typeHome, problem, noWindow, adding, add, browse };
}

type Form = ReturnType<typeof useAddForm>;

/** The account's name and its Codex folder, which ApplyCalm makes when it is left empty. */
function NameStep({ form, id }: { readonly form: Form; readonly id: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { problem } = form;
  const wrong = form.noWindow ? "noWindow" : problem;
  return (
    <form
      // The browser's own check of the length would stop Continue without a word of ours.
      noValidate
      id={id}
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (!form.adding && form.name.trim() !== "") void form.add();
      }}
    >
      <TextField
        label={t("settings.providers.accountNameLabel")}
        description={t("settings.providers.accountNameHelp")}
        defaultValue={form.name}
        name="codex-account-new-name"
        onChange={form.setName}
        maxLength={60}
        disabled={form.adding}
      />
      <TextField
        key={form.home.picked}
        label={t("settings.providers.accountHomeLabel")}
        description={t("settings.providers.accountHomeHelp")}
        defaultValue={form.home.text}
        name="codex-account-home"
        error={
          problem === undefined || isOfForm(problem) ? undefined : problemWords(t, problem, locale)
        }
        onChange={form.typeHome}
        maxLength={PLACE_MAX}
        disabled={form.adding}
      />
      <Button
        size="small"
        icon={FolderOpen}
        disabled={form.adding}
        className={`self-start ${OFF}`}
        onClick={() => void form.browse()}
      >
        {t("settings.providers.browsePath")}
      </Button>
      {wrong !== undefined && isOfForm(wrong) ? (
        <p role="alert" className="text-small text-danger">
          {problemWords(t, wrong, locale)}
        </p>
      ) : null}
    </form>
  );
}

/**
 * Add account, as T3 Code's "Add ChatGPT account": a name and a Codex folder, then the added
 * account's sign-in. "Finish later" leaves the sign-in to the account's page.
 */
export function AddAccountDialog(props: AddAccountDialogProps) {
  const { t } = useTranslation();
  const form = useAddForm(props);
  const formId = useId();
  const footer = props.added ? (
    <Button onClick={props.onClose}>{t("settings.providers.finishLater")}</Button>
  ) : (
    <>
      <Button disabled={form.adding} className={OFF} onClick={props.onClose}>
        {t("settings.providers.cancelAdd")}
      </Button>
      <Button
        kind="main"
        type="submit"
        form={formId}
        disabled={form.adding || form.name.trim() === ""}
      >
        {form.adding ? t("settings.providers.addingAccount") : t("settings.providers.continueAdd")}
      </Button>
    </>
  );
  return (
    <Dialog
      open={props.open}
      // While the account is added, Escape and a press outside wait, as Cancel does.
      onClose={() => (form.adding ? undefined : props.onClose())}
      title={props.added ? props.name : t("settings.providers.addAccountTitle")}
      description={t("settings.providers.addAccountHelp")}
      footer={footer}
      focusAfter={props.focusAfter}
    >
      {props.added ? (
        // The row brings the page's inset, which the dialog's own padding already gives.
        <div className="-mx-4 -my-3">{props.setup}</div>
      ) : (
        <NameStep form={form} id={formId} />
      )}
    </Dialog>
  );
}
