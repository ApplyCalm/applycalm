// Save this job beside a list whose jobs have no links: the bookmark of the browser's toolbar, with
// its words.
import { Button } from "@applycalm/ui";
import { BookmarkPlus } from "lucide-react";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useTabState } from "../workspace/LiveBrowser.tsx";
import { useSaveJob } from "../workspace/SaveJobButton.tsx";
import { canSavePage } from "../workspace/save-page.ts";
import { tabWithPage } from "../workspace/tab-with-page.ts";
import { useBrowserControl } from "../workspace/use-browser-control.ts";

export function SaveJobHere() {
  const { t } = useTranslation();
  const [trouble, setTrouble] = useState(false);
  const onTrouble = useCallback(() => setTrouble(true), []);
  const state = tabWithPage(useTabState(onTrouble));
  const { busy } = useBrowserControl(undefined, undefined, state !== undefined);
  const { saving, save } = useSaveJob(onTrouble);
  return (
    <>
      <Button
        size="small"
        icon={BookmarkPlus}
        disabled={!canSavePage(state, busy) || saving}
        onClick={() => {
          setTrouble(false);
          save();
        }}
      >
        {t("browser.saveJob")}
      </Button>
      {trouble ? (
        <p role="alert" className="order-last w-full text-small text-danger">
          {t("browser.trouble")}
        </p>
      ) : null}
    </>
  );
}
