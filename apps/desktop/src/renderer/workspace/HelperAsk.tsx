// What a helper on a provider new to the application waits for: who would get its details, in the
// words of the agent menu, and the person's yes or no (ARCHITECTURE §3.7).
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@applycalm/ui";
import type { HelperRow } from "../preview/helper-row.ts";
import { sharingWords } from "../settings/providers/provider-words.ts";
import { useRunActions } from "./run-actions.ts";

export function HelperAsk({ helper: { id, agent } }: { readonly helper: HelperRow }) {
  const { t } = useTranslation();
  const answer = useRunActions()?.answerHelper;
  const [sent, setSent] = useState(false);
  const say = async (allow: boolean) => {
    if (answer === undefined || sent) return;
    setSent(true);
    try {
      await answer(id, allow);
    } catch (error) {
      // The buttons come back, and the failure rises as every failed call's does.
      setSent(false);
      throw error;
    }
  };
  return (
    <div data-part="helper-ask" className="flex flex-col gap-2">
      <p>
        {agent === undefined ? null : sharingWords(t, agent)} {t("feed.helper.askOnce")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button kind="main" aria-disabled={sent} onClick={() => void say(true)}>
          {t("feed.helper.allow")}
        </Button>
        <Button aria-disabled={sent} onClick={() => void say(false)}>
          {t("feed.helper.refuse")}
        </Button>
      </div>
    </div>
  );
}
