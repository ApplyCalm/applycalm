import { Lock, LockOpen, X } from "lucide-react";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, CutText, Dialog, Icon, IconButton, TextField } from "@applycalm/ui";
import type { LockedPreview } from "./attachment-preview.ts";
import { draftField } from "./draft-field.ts";
import { unlock } from "./locked-pdf.ts";

interface LockedRowProps {
  readonly name: string;
  readonly onUnlock: (() => void) | undefined;
  readonly remove: () => void;
}

/** A locked PDF of the draft, with the way to open it or let it go. */
export function LockedRow({ name, onUnlock, remove }: LockedRowProps) {
  const { t } = useTranslation();
  return (
    <li className="flex min-w-0 shrink-0 items-center gap-2 text-small">
      <Icon icon={Lock} className="text-attention" />
      <CutText className="min-w-0 flex-1" text={name} title={name} />
      <Button
        size="small"
        aria-label={t("composer.unlockNamed", { name })}
        onClick={(event) => {
          if (event.detail <= 1) onUnlock?.();
        }}
      >
        {t("composer.unlock")}
      </Button>
      <IconButton
        icon={X}
        name={t("composer.removePicture", { name })}
        onClick={(event) => {
          if (event.detail <= 1) remove();
        }}
      />
    </li>
  );
}

interface FormProps {
  readonly id: string;
  readonly locked: LockedPreview;
  readonly onDone: () => void;
}

/** The password's field. The form alone holds the password, and lets go of it on each try. */
function PasswordForm({ id, locked, onDone }: FormProps) {
  const { t } = useTranslation();
  const [wrong, setWrong] = useState(false);
  const trying = useRef<AbortController>(undefined);
  useEffect(() => () => trying.current?.abort(), []);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const password = new FormData(form).get("password");
    form.reset();
    form.querySelector("input")?.focus();
    if (typeof password !== "string" || password === "") return;
    trying.current?.abort();
    trying.current = new AbortController();
    const opened = await unlock(locked, password, trying.current.signal);
    if (opened === "wrong") setWrong(true);
    if (opened === "done") onDone();
  };
  return (
    <form
      id={id}
      aria-live="polite"
      // The dialog cuts at its body's edge, so the field's focus line lies inside.
      className="[&_input]:-outline-offset-2!"
      onSubmit={(event) => void submit(event)}
    >
      <TextField
        name="password"
        label={t("composer.filePassword")}
        defaultValue=""
        secret="empty"
        error={wrong ? t("composer.wrongPassword") : undefined}
      />
    </form>
  );
}

/** Asks for the password of a locked PDF, as T3 Code's `FilePasswordPrompt` does. */
export function UnlockDialog({
  locked,
  onClose,
}: {
  readonly locked: LockedPreview | undefined;
  readonly onClose: (event: Event) => void;
}) {
  const { t } = useTranslation();
  const form = useId();
  // The Unlock button of a file that opened is gone, so the draft's field takes the focus.
  const after = useRef<HTMLElement | null>(null);
  // Enter in the field presses the button too, so its press says what closed the dialog.
  const press = useRef<Event>(undefined);
  const close = (event: Event, field: HTMLElement | null) => {
    after.current = field;
    onClose(event);
  };
  return (
    <Dialog
      open={locked !== undefined}
      onClose={(event) => close(event, null)}
      focusAfter={after}
      title={locked?.file.name ?? ""}
      description={t("composer.passwordAbout")}
      footer={
        <>
          <Button onClick={(event) => close(event.nativeEvent, null)}>
            {t("composer.closePreview")}
          </Button>
          <Button
            kind="main"
            icon={LockOpen}
            type="submit"
            form={form}
            onClick={(event) => {
              press.current = event.nativeEvent;
            }}
          >
            {t("composer.unlock")}
          </Button>
        </>
      }
    >
      {locked === undefined ? null : (
        <PasswordForm
          key={locked.file.key}
          id={form}
          locked={locked}
          onDone={() => {
            if (press.current) close(press.current, draftField(locked.draft));
          }}
        />
      )}
    </Dialog>
  );
}
