import { Undo2 } from "lucide-react";
import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, IconButton } from "@applycalm/ui";
import { ResetFocus } from "./reset-focus.ts";

interface ResetCodexProps {
  readonly onReset: () => void;
  readonly disabled: boolean;
}

/**
 * Takes the person's own Codex back to its defaults: the saved model, reasoning and speed, and
 * all that is set for the tool. It asks first, as T3 Code's reset of a provider's first instance does.
 */
export function ResetCodex({ onReset, disabled }: ResetCodexProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const afterResetRef = useContext(ResetFocus);
  return (
    <>
      <IconButton
        icon={Undo2}
        pointing
        name={t("settings.providers.resetCodex")}
        disabled={disabled}
        onClick={() => setOpen(true)}
      />
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t("settings.providers.resetCodexTitle")}
        confirm={t("settings.providers.resetCodexConfirm")}
        cancel={t("settings.providers.resetCodexCancel")}
        onConfirm={() => {
          setOpen(false);
          if (afterResetRef !== null) afterResetRef.current = true;
          onReset();
        }}
      >
        <p>{t("settings.providers.resetCodexBody")}</p>
      </ConfirmDialog>
    </>
  );
}
