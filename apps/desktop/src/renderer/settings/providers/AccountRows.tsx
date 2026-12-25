import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, ConfirmDialog, TextField } from "@applycalm/ui";
import type { ProviderId } from "../../../shared/providers.ts";
import type { CodexAccount } from "../../../shared/settings.ts";
import type { NamedSetup } from "../../../shared/setups.ts";
import { providerName } from "./provider-words.ts";
import { SettingsRow } from "./SettingsRow.tsx";

// A quiet button that is off looks sunken, so it does not read as one the person can press.
const OFF = "disabled:bg-sunken disabled:text-ink-muted";

interface NameRowProps {
  readonly account: NamedSetup;
  readonly onRename: (name: string) => void;
  readonly disabled: boolean;
}

/** The account's name, which the list and the header show. Keyed by it, so a new name resets the draft. */
export function NameRow({ account, onRename, disabled }: NameRowProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(account.name);
  const clean = draft.trim();
  return (
    <SettingsRow title={t("settings.providers.nameRow")} part="account-name">
      <div className="flex flex-col gap-3">
        <TextField
          label={t("settings.providers.accountNameLabel")}
          defaultValue={account.name}
          name="codex-account-name"
          onChange={setDraft}
          disabled={disabled}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="small"
            disabled={disabled || clean === "" || clean === account.name}
            className={OFF}
            onClick={() => onRename(clean)}
          >
            {t("settings.providers.saveName")}
          </Button>
        </div>
      </div>
    </SettingsRow>
  );
}

/** Where Codex keeps the account's sign-in: a home ApplyCalm made, or one the person named. */
export function HomeRow({ account }: { readonly account: CodexAccount }) {
  const { t } = useTranslation();
  const description =
    account.home === undefined ? (
      t("settings.providers.homeMade")
    ) : (
      <span className="flex flex-col gap-0.5">
        <span>{t("settings.providers.homeNamed")}</span>
        {/* An inline bdi, so the line starts where the page's language starts, as its neighbours do. */}
        <span className="break-all text-ink">
          <bdi dir="ltr">{account.home}</bdi>
        </span>
      </span>
    );
  return <SettingsRow title={t("settings.providers.homeRow")} description={description} />;
}

interface UseRowProps {
  /** The name of the Codex runs use now. */
  readonly inUseName: string;
  /** Whether this page's Codex is the one runs use. */
  readonly inUse: boolean;
  readonly onUse: () => void;
  readonly disabled: boolean;
}

/** Which Codex runs applications, and a way to make it this one. */
export function UseRow({ inUseName, inUse, onUse, disabled }: UseRowProps) {
  const { t } = useTranslation();
  const description = inUse
    ? t("settings.providers.runsThis")
    : t("settings.providers.runsOther", { name: inUseName });
  const control = inUse ? undefined : (
    <Button size="small" disabled={disabled} className={OFF} onClick={onUse}>
      {t("settings.providers.useForApplications")}
    </Button>
  );
  return (
    <SettingsRow
      title={t("settings.providers.runsRow")}
      description={description}
      control={control}
      part="account-use"
    />
  );
}

interface RemoveRowProps {
  readonly account: CodexAccount;
  /** The default Codex folder is inside this account's folder, so Remove deletes it too. */
  readonly holdsDefault: boolean | undefined;
  readonly onRemove: (busy: () => void, held: boolean) => void;
  readonly disabled: boolean;
}

/** Removes the account, after the person reads what goes with it. */
export function RemoveRow({ account, holdsDefault, onRemove, disabled }: RemoveRowProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [inUse, setInUse] = useState(false);
  const description = inUse ? (
    <p role="alert" className="text-danger" ref={showWarning}>
      {t("settings.providers.removeBusy")}
    </p>
  ) : holdsDefault === undefined ? undefined : holdsDefault ? (
    t("settings.providers.removeHelpDefault")
  ) : (
    t("settings.providers.removeHelp")
  );
  return (
    <SettingsRow
      title={t("settings.providers.removeRow")}
      description={description}
      control={
        <Button
          kind="remove"
          size="small"
          icon={Trash2}
          disabled={disabled || holdsDefault === undefined}
          onClick={() => setOpen(true)}
        >
          {t("settings.providers.removeAccount")}
        </Button>
      }
      part="account-remove"
    >
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t("settings.providers.removeTitle", { name: account.name })}
        confirm={t("remove.confirm")}
        cancel={t("remove.cancel")}
        onConfirm={() => {
          setOpen(false);
          setInUse(false);
          onRemove(() => setInUse(true), holdsDefault === true);
        }}
      >
        <RemoveWhat account={account} holdsDefault={holdsDefault === true} />
      </ConfirmDialog>
    </SettingsRow>
  );
}

interface RemoveSetupRowProps {
  readonly provider: ProviderId;
  readonly account: NamedSetup;
  readonly onRemove: () => void;
  readonly disabled: boolean;
}

/** Removes a setup of a provider other than Codex. ApplyCalm made no folder for it to delete. */
export function RemoveSetupRow({ provider, account, onRemove, disabled }: RemoveSetupRowProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const name = providerName(t, provider);
  return (
    <SettingsRow
      title={t("settings.providers.removeRow")}
      description={t("settings.providers.removeSetupHelp", { name })}
      control={
        <Button
          kind="remove"
          size="small"
          icon={Trash2}
          disabled={disabled}
          onClick={() => setOpen(true)}
        >
          {t("settings.providers.removeAccount")}
        </Button>
      }
      part="account-remove"
    >
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t("settings.providers.removeTitle", { name: account.name })}
        confirm={t("remove.confirm")}
        cancel={t("remove.cancel")}
        onConfirm={() => {
          setOpen(false);
          onRemove();
        }}
      >
        <p>{t("settings.providers.removeSetupWhat")}</p>
        <p className="text-ink-muted">{t("remove.final")}</p>
      </ConfirmDialog>
    </SettingsRow>
  );
}

/** What Remove deletes: the folder ApplyCalm made, or nothing of a folder the person named. */
function RemoveWhat({ account, holdsDefault }: { account: CodexAccount; holdsDefault: boolean }) {
  const { t } = useTranslation();
  if (account.home !== undefined) {
    return (
      <>
        <p>{t("settings.providers.removeNamed")}</p>
        <p className="break-all">
          <bdi dir="ltr">{account.home}</bdi>
        </p>
      </>
    );
  }
  return (
    <>
      <p>
        {holdsDefault
          ? t("settings.providers.removeMadeDefault")
          : t("settings.providers.removeMade")}
      </p>
      <p className="text-ink-muted">{t("remove.final")}</p>
    </>
  );
}

function showWarning(node: HTMLParagraphElement | null) {
  node?.scrollIntoView({ block: "nearest" });
}
