// What the agent scheduled for later (ac_schedule_task): the day the person hears to follow up,
// with a way to their usual one and back, or that this employer's job list can be followed.
import { Button, Icon } from "@applycalm/ui";
import { Building2, CalendarClock, type LucideIcon } from "lucide-react";
import { type ReactNode, use, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChoicesContext } from "../choices.ts";
import { FollowButton, useFollowState } from "../employers/EmployerLinks.tsx";
import { daysLong } from "../format.ts";
import { useLocale } from "../i18n.ts";
import type { FollowTipItem, FollowUpPlanItem } from "./agent-items.ts";
import { planWords } from "./plan-words.ts";
import { When } from "./When.tsx";

interface PlanLineProps {
  readonly at: Date;
  readonly icon: LucideIcon;
  readonly words: string;
  readonly why?: string | undefined;
  readonly children?: ReactNode;
}

function PlanLine({ at, icon, words, why, children }: PlanLineProps) {
  return (
    <div data-part="agent-plan" className="flex items-baseline gap-2 text-small">
      <When at={at} />
      <Icon icon={icon} className="mt-0.5 self-start text-ink-muted" />
      <div className="flex min-w-0 flex-col items-start gap-2">
        <div className="flex flex-col gap-1 text-pretty">
          <p>{words}</p>
          {why === undefined ? null : <p className="text-ink-muted">{why}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}

interface OtherDaysProps {
  readonly application: string;
  /** What the press takes: the person's usual days, or those the agent planned. */
  readonly takes: "usual" | "planned";
  readonly days: number;
}

/** Changes between the person's usual days to follow up and those the agent planned. */
function OtherDays({ application, takes, days }: OtherDaysProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const [failed, setFailed] = useState(false);
  const change = async () => {
    setFailed(false);
    try {
      await window.applycalm.setFollowUp({ application, day: takes });
    } catch (error) {
      // The line says so, and the button tries again. The cause goes to the developer console.
      console.error(error);
      setFailed(true);
    }
  };
  const name = { days: daysLong(days, locale) };
  // One button for both, so the keyboard stays on it when its words change.
  return (
    <>
      <Button size="small" onClick={() => void change()}>
        {takes === "usual" ? t("feed.planUsual", name) : t("feed.planAgain", name)}
      </Button>
      {failed ? (
        <p role="alert" className="text-danger">
          {t("feed.planFailed")}
        </p>
      ) : null}
    </>
  );
}

function PlannedFollowUp({ item }: { readonly item: FollowUpPlanItem }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { followUpAfterDays: usual } = use(ChoicesContext);
  const { open } = item;
  const changes = open !== undefined && usual !== 0;
  return (
    <PlanLine
      at={item.at}
      icon={CalendarClock}
      words={planWords(t, item, locale, usual)}
      why={changes && !item.usual ? t("feed.planWhy") : undefined}
    >
      {changes ? (
        <OtherDays
          application={open}
          takes={item.usual ? "planned" : "usual"}
          days={item.usual ? item.days : usual}
        />
      ) : null}
    </PlanLine>
  );
}

function FollowTip({ item }: { readonly item: FollowTipItem }) {
  const { t } = useTranslation();
  const follow = useFollowState(item.application);
  // Nothing to follow is nothing to say, as once the job's link was changed.
  if (follow.state === "none") return null;
  const words = follow.state === "followed" ? t("feed.followTipDone") : t("feed.followTip");
  return (
    <PlanLine at={item.at} icon={Building2} words={words}>
      <FollowButton application={item.application} follow={follow} kind="quiet" />
    </PlanLine>
  );
}

export const AgentPlan = ({ item }: { readonly item: FollowTipItem | FollowUpPlanItem }) =>
  item.kind === "followTip" ? <FollowTip item={item} /> : <PlannedFollowUp item={item} />;
