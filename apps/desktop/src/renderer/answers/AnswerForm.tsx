// One saved answer, open to edit: its question as a card last saved it, the answer, Save, and
// Remove, which asks first as My profile's Remove does (DESIGN.md, My profile). Drawn on
// 2026-12-03 while the owner was away (PROGRESS, Questions 17).
import { Trash2 } from "lucide-react";
import { use, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ANSWER_TEXT_MAX, type AnswerEdit, type SavedAnswer } from "../../shared/answers.ts";
import { ChoicesContext } from "../choices.ts";
import { count } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { Fields, Read } from "@applycalm/core/profile-forms";
import { FormPage } from "../profile/FormPage.tsx";
import { type Save, SaveRow, useSubmit } from "../profile/use-submit.tsx";
import type { SettingsState } from "../use-settings.ts";
import { Button, ConfirmDialog, ContentText, TextField } from "@applycalm/ui";

/** Removes a saved answer by its id. Undefined on a preview page, which removes nothing. */
export type RemoveAnswer = ((id: string) => Promise<void>) | undefined;

/** Reads the answer the person wrote, without the spaces around it. */
function readAnswer(id: string): (get: Fields) => Read<AnswerEdit, "answer"> {
  return (get) => {
    const text = get("answer").trim();
    if (text === "") return { problems: { answer: "required" } };
    if (text.length > ANSWER_TEXT_MAX) return { problems: { answer: "tooLong" } };
    return { input: { id, text } };
  };
}

interface RemovalProps {
  readonly id: string;
  readonly remove: RemoveAnswer;
  /** The address asks for the dialog to be open, as a preview page draws it. */
  readonly asked: boolean;
}

/** Remove at the form's other end, which asks in a dialog first unless the person turned that off. */
function AnswerRemoval({ id, remove, asked }: RemovalProps) {
  const { t } = useTranslation();
  const { askBeforeForget } = use(ChoicesContext);
  const [open, setOpen] = useState(asked);
  const [failed, setFailed] = useState(false);
  // A second Remove while the first still runs would ask the main process twice.
  const busy = useRef(false);
  function confirm(): void {
    setOpen(false);
    if (remove === undefined || busy.current) return;
    busy.current = true;
    setFailed(false);
    remove(id)
      .catch((error: unknown) => {
        // The person sees that nothing was removed. The cause goes to the developer console.
        console.error(error);
        setFailed(true);
      })
      .finally(() => {
        busy.current = false;
      });
  }
  return (
    <div className="flex flex-col items-end gap-2">
      {failed ? (
        <p role="alert" className="text-small text-danger">
          {t("profile.removeFailed")}
        </p>
      ) : null}
      <Button
        kind="remove"
        icon={Trash2}
        onClick={() => (askBeforeForget ? setOpen(true) : confirm())}
      >
        {t("answers.remove")}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t("answers.removeTitle")}
        confirm={t("remove.confirm")}
        cancel={t("remove.cancel")}
        onConfirm={confirm}
      >
        <p>{t("answers.removeHint")}</p>
        <p className="text-ink-muted">{t("remove.final")}</p>
      </ConfirmDialog>
    </div>
  );
}

interface AnswerFormProps {
  readonly route: string;
  readonly state: SettingsState;
  readonly answer: SavedAnswer;
  readonly save: Save<AnswerEdit>;
  readonly remove: RemoveAnswer;
  /** The address asks for Remove's dialog to be open. */
  readonly asked: boolean;
}

export function AnswerForm({ route, state, answer, save, remove, asked }: AnswerFormProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { problems, failed, onSubmit } = useSubmit(readAnswer(answer.id), save);
  const problem =
    problems.answer === "required"
      ? t("form.required")
      : problems.answer === "tooLong"
        ? t("form.tooLong", { max: count(ANSWER_TEXT_MAX, locale) })
        : undefined;
  return (
    <FormPage
      route={route}
      current="answers"
      state={state}
      title={t("answers.editTitle")}
      onSubmit={onSubmit}
    >
      <div className="flex flex-col gap-1">
        <p className="text-small font-medium">{t("answers.question")}</p>
        <ContentText className="text-body">{answer.question}</ContentText>
      </div>
      <TextField
        name="answer"
        label={t("answers.answer")}
        defaultValue={answer.answer}
        description={t("answers.answerHint")}
        error={problem}
        multiline
        rows={6}
      />
      <SaveRow
        label={t("answers.save")}
        failed={failed}
        remove={<AnswerRemoval id={answer.id} remove={remove} asked={asked} />}
      />
    </FormPage>
  );
}
