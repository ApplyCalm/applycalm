import { Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import { SettingsRow } from "./SettingsRow.tsx";

// A quiet button that is off looks sunken, so it does not read as one the person can press.
const OFF = "disabled:bg-sunken disabled:text-ink-muted";

interface AccountsRowProps {
  /** Opens Add account's dialog. */
  readonly onStartAdd: () => void;
  readonly disabled: boolean;
}

/** Codex accounts beside this one, as T3 Code's Add account. */
export function AccountsRow(props: AccountsRowProps) {
  const { t } = useTranslation();
  return (
    <SettingsRow
      title={t("settings.providers.accountsRow")}
      description={t("settings.providers.accountsHelp")}
      control={
        <Button
          size="small"
          icon={Plus}
          disabled={props.disabled}
          className={OFF}
          onClick={props.onStartAdd}
        >
          {t("settings.providers.addAccount")}
        </Button>
      }
      part="codex-accounts"
    />
  );
}
