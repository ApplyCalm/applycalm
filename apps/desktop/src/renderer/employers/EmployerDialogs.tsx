// The dialogs that follow an employer, change the words that limit its jobs and stop following it.
import { Button, ConfirmDialog, Dialog, TextField } from "@applycalm/ui";
import { type ReactNode, type SubmitEvent, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ADDRESS_MAX, type FollowedEmployer, WORDS_MAX } from "../../shared/scout.ts";
import { isolated } from "../format.ts";

type Outcome = "done" | "unknown";
type State = "saving" | "unknown" | "failed" | undefined;

interface FormDialogProps {
  readonly title: string;
  readonly intro: string;
  readonly confirm: string;
  /** Whether the form can be sent as it stands. */
  readonly ready: boolean;
  readonly save: () => Promise<Outcome>;
  /** Follows a save that ends while the dialog is still open. */
  readonly onDone?: () => void;
  readonly onClose: () => void;
  readonly children: (state: State) => ReactNode;
}

/** A form in a dialog. One that could not be saved stays open with its words. */
function FormDialog({
  title,
  intro,
  confirm,
  ready,
  save,
  onDone,
  onClose,
  children,
}: FormDialogProps) {
  const { t } = useTranslation();
  const form = useId();
  const [state, setState] = useState<State>();
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!ready || state === "saving") return;
    setState("saving");
    try {
      const outcome = await save();
      // Closed meanwhile, it leaves a dialog the person opened since as it is.
      if (!open.current) return;
      if (outcome === "unknown") setState("unknown");
      else {
        onDone?.();
        onClose();
      }
    } catch (error) {
      console.error(error);
      setState("failed");
    }
  };
  return (
    <Dialog
      open
      narrow
      onClose={onClose}
      title={title}
      description={intro}
      footer={
        <>
          <Button onClick={onClose}>{t("commands.cancel")}</Button>
          <Button type="submit" form={form} kind="main" disabled={!ready || state === "saving"}>
            {confirm}
          </Button>
        </>
      }
    >
      <form id={form} className="flex flex-col gap-4" onSubmit={(event) => void submit(event)}>
        {children(state)}
      </form>
    </Dialog>
  );
}

function WordsField({
  words,
  error,
  onChange,
}: {
  readonly words: string;
  readonly error?: string | undefined;
  readonly onChange: (words: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <TextField
      label={t("employers.words")}
      defaultValue={words}
      description={t("employers.wordsHelp")}
      error={error}
      maxLength={WORDS_MAX}
      onChange={onChange}
    />
  );
}

/** Asks for the address of an employer's job list, and the words its jobs must have. */
export function FollowDialog({
  onClose,
  onFollowed,
}: {
  readonly onClose: () => void;
  readonly onFollowed: () => void;
}) {
  const { t } = useTranslation();
  const [address, setAddress] = useState("");
  const [words, setWords] = useState("");
  const follow = async () =>
    (await window.applycalm.followEmployer({ address, words })) ? "done" : "unknown";
  return (
    <FormDialog
      title={t("employers.follow")}
      intro={t("employers.followIntro")}
      confirm={t("employers.followYes")}
      ready={address.trim() !== ""}
      save={follow}
      onDone={onFollowed}
      onClose={onClose}
    >
      {(state) => (
        <>
          <TextField
            label={t("employers.address")}
            defaultValue=""
            description={t("employers.addressHelp")}
            error={
              state === "unknown"
                ? t("employers.unknown")
                : state === "failed"
                  ? t("employers.followFailed")
                  : undefined
            }
            maxLength={ADDRESS_MAX}
            onChange={setAddress}
          />
          <WordsField words="" onChange={setWords} />
        </>
      )}
    </FormDialog>
  );
}

interface EmployerDialogProps {
  readonly employer: FollowedEmployer;
  readonly onClose: () => void;
}

export function WordsDialog({ employer, onClose }: EmployerDialogProps) {
  const { t } = useTranslation();
  const [words, setWords] = useState(employer.words);
  const change = async () => {
    await window.applycalm.changeFollowedWords({ employer: employer.id, words });
    return "done" as const;
  };
  return (
    <FormDialog
      title={t("employers.wordsTitle", { name: isolated(employer.name) })}
      intro={t("employers.wordsIntro")}
      confirm={t("employers.save")}
      ready
      save={change}
      onClose={onClose}
    >
      {(state) => (
        <WordsField
          words={employer.words}
          error={state === "failed" ? t("employers.failed") : undefined}
          onChange={setWords}
        />
      )}
    </FormDialog>
  );
}

/** Asks before an employer leaves the page with its jobs. */
export function StopDialog({
  employer,
  onClose,
  onStop,
}: EmployerDialogProps & { readonly onStop: () => void }) {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      open
      title={t("employers.stopTitle")}
      confirm={t("employers.stop")}
      cancel={t("commands.cancel")}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onConfirm={() => {
        onClose();
        onStop();
      }}
    >
      <p className="font-medium wrap-anywhere">
        <bdi>{employer.name}</bdi>
      </p>
      <p>{t("employers.stopReason")}</p>
    </ConfirmDialog>
  );
}
