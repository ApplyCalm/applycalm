// What the agent scheduled for later (ac_schedule_task): the day the person hears to follow up,
// with the way back to their usual one, or that this employer's job list can be followed.
import { Button, Icon } from "@applycalm/ui";
import { Building2, CalendarClock } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FollowEmployer } from "../employers/EmployerLinks.tsx";
import { useLocale } from "../i18n.ts";
import type { FollowTipItem, FollowUpPlanItem } from "./agent-items.ts";
import { planWords } from "./plan-words.ts";
import { When } from "./When.tsx";

/** Goes back to the person's usual day to follow up. */
function UsualDay({ application }: { readonly application: string }) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const goBack = async () => {
    setFailed(false);
    try {
      await window.applycalm.setFollowUp({ application, day: "usual" });
    } catch (error) {
      // The line says so, and the button tries again. The cause goes to the developer console.
      console.error(error);
      setFailed(true);
    }
  };
  return (
    <>
      <Button size="small" onClick={() => void goBack()}>
        {t("feed.planUsual")}
      </Button>
      {failed ? (
        <p role="alert" className="text-danger">
          {t("feed.planUsualFailed")}
        </p>
      ) : null}
    </>
  );
}

export function AgentPlan({ item }: { readonly item: FollowTipItem | FollowUpPlanItem }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const tip = item.kind === "followTip";
  return (
    <div data-part="agent-plan" className="flex items-baseline gap-2 text-small">
      <When at={item.at} />
      <Icon icon={tip ? Building2 : CalendarClock} className="mt-0.5 self-start text-ink-muted" />
      <div className="flex min-w-0 flex-col items-start gap-2">
        <p className="text-pretty">{planWords(t, item, locale)}</p>
        {tip ? <FollowEmployer application={item.application} kind="quiet" /> : null}
        {tip || item.undo === undefined ? null : (
          <>
            <p className="text-pretty text-ink-muted">{t("feed.planWhy")}</p>
            <UsualDay application={item.undo} />
          </>
        )}
      </div>
    </div>
  );
}
