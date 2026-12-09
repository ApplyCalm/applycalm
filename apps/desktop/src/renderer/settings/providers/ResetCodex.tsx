import { Undo2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog, IconButton } from "@applycalm/ui";

interface ResetCodexProps {
  readonly onReset: () => void;
  readonly disabled: boolean;
}

/**
 * Takes the person's own Codex back to its defaults: the saved model, reasoning, speed and path.
 * It asks first, as T3 Code's reset of a provider's first instance does.
 */
export function ResetCodex({ onReset, disabled }: ResetCodexProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton
        icon={Undo2}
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
          onReset();
        }}
      >
        <p>{t("settings.providers.resetCodexBody")}</p>
      </ConfirmDialog>
    </>
  );
}
