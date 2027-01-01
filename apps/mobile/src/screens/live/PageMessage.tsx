import { useTranslation } from "react-i18next";
import type { Box } from "@applycalm/core/phone-side/live/page-shown";
import { Button } from "../../parts/Button.tsx";
import { Said } from "../../parts/Said.tsx";
import { SheetTitle } from "../../parts/SheetTitle.tsx";
import { SheetBody } from "./sheet-ends.tsx";

interface PageMessageProps {
  readonly box: Box;
  /** Whether an answer can go now. */
  readonly ready: boolean;
  readonly onAnswer: (ok: boolean) => void;
}

/** The page's own message, whose words are the site's and not the app's. A site can stand in the
 * page of another, so it names the one the computer says, or none. */
export function PageMessage({ box, ready, onAnswer }: PageMessageProps) {
  const { t } = useTranslation();
  const buttons = (
    <>
      <Button label={t("action.ok")} disabled={!ready} onPress={() => onAnswer(true)} />
      {box.kind === "confirm" ? (
        <Button label={t("action.cancel")} disabled={!ready} onPress={() => onAnswer(false)} />
      ) : null}
    </>
  );
  return (
    <SheetBody buttons={buttons}>
      <SheetTitle>
        {box.site === undefined ? t("live.messageHere") : t("live.message", { site: box.site })}
      </SheetTitle>
      <Said>{box.message}</Said>
    </SheetBody>
  );
}
