// The ways to Your turn from the pages where something waits: the Applications list, a search in Find
// jobs, and what follows a form that was sent.
import { ListChecks } from "lucide-react";
import { use } from "react";
import { useTranslation } from "react-i18next";
import { count } from "../format.ts";
import { useFrameData } from "../frame/frame-data.ts";
import { searchOf } from "../frame/search-groups.ts";
import { useWaitingNow } from "../frame/use-waiting-now.ts";
import { useLocale } from "../i18n.ts";
import { DraftOwnerContext } from "../workspace/kept.ts";
import { PageLink } from "../workspace/PageLink.tsx";
import { nextStep, turnRoute, waitingRoute } from "./turn-route.ts";

/** Beside the first group that needs the person, once more than one waits. */
export function SeeWaiting() {
  const { t } = useTranslation();
  const waiting = useWaitingNow() ?? [];
  if (waiting.length < 2) return null;
  return <PageLink icon={ListChecks} to={turnRoute()} words={t("turn.see")} />;
}

/** On a search's page: how many of its applications wait, and the way to them. */
export function SearchWaits({ search }: { readonly search: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { threads } = useFrameData();
  const waiting = useWaitingNow() ?? [];
  const own = waiting.filter(({ id }) => searchOf(threads, id) === search);
  const [first] = own;
  if (first === undefined) return null;
  const many = own.length;
  const alone = many === 1;
  return (
    <div
      data-part="search-waits"
      className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line bg-raised px-4 py-2"
    >
      <p role="status" className="min-w-0 text-small">
        {t("turn.inSearch", { count: many, n: count(many, locale) })}
      </p>
      <PageLink
        icon={ListChecks}
        to={alone ? `workspace/${first.id}` : turnRoute()}
        words={alone ? t("turn.openApplication") : t("turn.see")}
      />
    </div>
  );
}

/** After a form was sent: the next thing that waits, if any does. */
export function NextWaiting({ after }: { readonly after?: string }) {
  const { t } = useTranslation();
  const owner = use(DraftOwnerContext);
  const waiting = useWaitingNow() ?? [];
  const sent = after ?? owner;
  const to = sent === undefined ? waitingRoute(waiting) : nextStep(waiting, sent);
  return to === undefined ? null : (
    <PageLink icon={ListChecks} kind="main" to={to} words={t("turn.seeNext")} />
  );
}
