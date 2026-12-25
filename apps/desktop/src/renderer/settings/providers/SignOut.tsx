import { LogOut } from "lucide-react";
import { useState, useRef, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Button, ConfirmDialog } from "@applycalm/ui";
import { isolated } from "../../format.ts";
import type { CodexDetailProps } from "./CodexDetail.tsx";

export function offersSignOut({ busy, codex }: CodexDetailProps) {
  return (
    busy !== "signingIn" &&
    busy !== "installing" &&
    typeof codex !== "string" &&
    codex.signedIn &&
    (codex.accountKind === "chatgpt" || codex.accountKind === "apiKey")
  );
}

export function SignOut({
  props,
  statusRef,
}: {
  readonly props: CodexDetailProps;
  readonly statusRef: RefObject<HTMLParagraphElement | null>;
}) {
  const confirmed = useRef(false);
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const { account, sharing } = props.place;
  const name = account ? isolated(account.name) : t("settings.providers.ownCodex");
  return (
    <>
      <Button
        size="small"
        icon={LogOut}
        pointing
        className="disabled:bg-sunken disabled:text-ink-muted"
        disabled={props.busy !== "none" || props.checking === true}
        onClick={() => {
          confirmed.current = false;
          setOpen(true);
        }}
      >
        {t("settings.providers.signOut")}
      </Button>
      <ConfirmDialog
        open={open}
        finalFocus={() => (confirmed.current ? (statusRef.current ?? true) : true)}
        onOpenChange={setOpen}
        title={t("settings.providers.signOutTitle", { name })}
        confirm={t("settings.providers.signOut")}
        cancel={t("settings.providers.signOutCancel")}
        onConfirm={() => {
          confirmed.current = true;
          setOpen(false);
          props.actions.onSignOut();
        }}
      >
        <p>{t("settings.providers.signOutHelp")}</p>
        {sharing.length > 0 ? (
          <div>
            <p>{t("settings.providers.signOutOthers")}</p>
            <ul className="list-disc ps-5">
              {sharing.map((other) => (
                <li key={other.id}>
                  <bdi className="break-all">{other.name}</bdi>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </ConfirmDialog>
    </>
  );
}
