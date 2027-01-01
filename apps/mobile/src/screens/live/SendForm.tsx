import { useTranslation } from "react-i18next";
import { Button } from "../../parts/Button.tsx";
import { Said } from "../../parts/Said.tsx";
import { SheetTitle } from "../../parts/SheetTitle.tsx";
import { Words } from "../../parts/Words.tsx";
import { SheetBody } from "./sheet-ends.tsx";
import type { HeldForm } from "@applycalm/core/phone-side/waits";

interface SendFormProps {
  readonly form: HeldForm;
  readonly onSend: () => void;
  readonly onClose: () => void;
}

/** The form ApplyCalm held, and the person's own Send it. */
export function SendForm({ form: { site, ready }, onSend, onClose }: SendFormProps) {
  const { t } = useTranslation();
  const buttons = (
    <>
      <Button kind="main" label={t("feed.sendIt")} disabled={!ready} onPress={onSend} />
      <Button label={t("action.cancel")} onPress={onClose} />
    </>
  );
  return (
    <SheetBody buttons={buttons}>
      <SheetTitle>{t("live.heldTitle", { site })}</SheetTitle>
      <Words>{t("live.heldBody")}</Words>
      <Words>{t("live.heldWhole")}</Words>
      {ready ? null : <Said>{t("feed.heldWaits")}</Said>}
    </SheetBody>
  );
}
