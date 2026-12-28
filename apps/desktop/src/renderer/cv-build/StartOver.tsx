import { Button, ConfirmDialog } from "@applycalm/ui";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { dropAllUnsent } from "./unsent.ts";

const ends = () => {
  dropAllUnsent();
  window.applycalm.endCvBuild().catch((error: unknown) => window.reportError(error));
};

/** Leads back to the ways to start, while there is nothing to lose yet. */
export function AnotherWay() {
  const { t } = useTranslation();
  return (
    <Button kind="plain" size="small" icon={RotateCcw} onClick={ends}>
      {t("cvBuild.anotherWay")}
    </Button>
  );
}

/** Forgets the pages read and the answers, and asks first. A saved CV stays. */
export function StartOver({ onAsks }: { readonly onAsks?: (asks: boolean) => void }) {
  const { t } = useTranslation();
  const [asking, setOpen] = useState(false);
  const setAsking = (asks: boolean) => {
    setOpen(asks);
    onAsks?.(asks);
  };
  return (
    <>
      <Button kind="plain" size="small" icon={RotateCcw} onClick={() => setAsking(true)}>
        {t("cvBuild.startOver")}
      </Button>
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t("cvBuild.startOverTitle")}
        confirm={t("cvBuild.startOver")}
        cancel={t("cvBuild.startOverKeep")}
        onConfirm={() => {
          setAsking(false);
          ends();
        }}
      >
        <p className="text-body">{t("cvBuild.startOverBody")}</p>
      </ConfirmDialog>
    </>
  );
}
