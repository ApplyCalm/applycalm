// The fit of an application of another computer, on the card of the app's own. Skip asks first, as
// only that computer brings the application back.
import { choiceOf } from "@applycalm/core/phone-side/fit-choice";
import { ConfirmDialog } from "@applycalm/ui";
import { useContext, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CardActionsContext } from "../workspace/card-actions.ts";
import { FitCard } from "../workspace/Cards.tsx";
import { type Fit, fitItem } from "./card-items.ts";
import type { JobNow } from "./other-now.ts";

interface OtherFitProps {
  readonly fit: Fit;
  readonly now: JobNow;
}

export function OtherFit({ fit, now: { open, picked } }: OtherFitProps) {
  const { t } = useTranslation();
  const actions = useContext(CardActionsContext);
  const [skips, setSkips] = useState(false);
  const asking = useMemo(
    () => (actions === undefined ? undefined : { ...actions, skip: () => setSkips(true) }),
    [actions],
  );
  const { cv = fit.proposed, language } = choiceOf(fit, picked);
  const { computer = "", off = true } = actions?.there ?? {};
  // Nothing can be sent now, so the question goes. The page says why.
  if (skips && off) setSkips(false);
  return (
    <>
      <CardActionsContext value={asking}>
        {/* The choice stays with the application, as its page closes when the person looks elsewhere. */}
        <FitCard
          item={fitItem(fit)}
          picked={{
            chosen: { cv, language },
            choose: (next) => open.pick({ cv: next.cv, language: next.language ?? language }),
          }}
        />
      </CardActionsContext>
      <ConfirmDialog
        open={skips}
        onOpenChange={setSkips}
        title={t("other.skip.ask")}
        confirm={t("fit.skip")}
        cancel={t("commands.cancel")}
        onConfirm={() => {
          setSkips(false);
          actions?.skip();
        }}
      >
        <p>{t("other.skip.help", { computer })}</p>
      </ConfirmDialog>
    </>
  );
}
