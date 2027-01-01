import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import CircleSlash from "lucide-react-native/icons/circle-slash";
import MonitorUp from "lucide-react-native/icons/monitor-up";
import { useTranslation } from "react-i18next";
import type { LookShown, OpenLook } from "../../finds/open-look.ts";
import type { LookTold } from "../../finds/told.ts";
import { isolated } from "../../isolated.ts";
import type { Connection } from "@applycalm/core/phone-side/phone-link";
import { Banner } from "../../parts/Banner.tsx";
import { Button } from "../../parts/Button.tsx";
import { QUIET_MS, useHeld } from "../../use.ts";
import { OldBanner } from "../Unreached.tsx";
import { notAnewWords } from "./look-words.ts";

interface ToldProps {
  readonly told: LookTold;
  readonly open: OpenLook;
  readonly off: boolean;
  readonly onNeeds: () => void;
  readonly onSearch: (search: string) => void;
}

/** What became of the person's last press on the search, with the way on. */
function Told({ told, open, off, onNeeds, onSearch }: ToldProps) {
  const { t } = useTranslation();
  const close = { onClose: open.heard };
  const warns = { icon: CircleAlert, tone: "attention" } as const;
  if (told.kind === "lost") return <Banner {...warns} text={t("finds.lost")} />;
  if (told.kind === "notArrived")
    return <Banner {...warns} text={t("finds.notArrived")} {...close} />;
  if (told.kind === "notTaken")
    return <Banner {...warns} tone="danger" text={t("finds.notTaken")} {...close} />;
  if (told.kind === "busy")
    return (
      <Banner {...warns} text={t("finds.busy")} {...close}>
        <Button label={t("finds.busyOpen")} onPress={() => onSearch(told.search)} />
      </Banner>
    );
  if (told.kind === "saidNo") {
    const { job, title } = told;
    return (
      <Banner icon={CircleSlash} text={t("finds.moved", { title: isolated(title) })} {...close}>
        <Button
          label={t("findAgain.undo")}
          disabled={off}
          onPress={() => void open.press({ kind: "no", job, title, no: false })}
        />
      </Banner>
    );
  }
  if (told.kind !== "started" && told.kind !== "haveNow") return null;
  const { kind, count } = told;
  const n = String(count);
  const begun =
    kind === "haveNow" ? t("finds.haveNow", { count, n }) : t("finds.startedNow", { count, n });
  const text = count === 0 ? t("finds.startedNone") : begun;
  // Nobody knows what became of the others, so the answer that never came is no success.
  const look = kind === "haveNow" ? warns : ({ icon: CircleCheck, tone: "success" } as const);
  return (
    <Banner {...look} text={text} {...close}>
      <Button label={t("finds.seeThem")} onPress={onNeeds} />
    </Banner>
  );
}

interface OldProps {
  readonly connection: Connection;
  readonly shown: Pick<LookShown, "told" | "trouble">;
  readonly open: OpenLook;
}

/** Why the search on show may be old, with the way to have it anew. */
export function MayBeOld({ connection, shown: { told, trouble }, open }: OldProps) {
  const { t } = useTranslation();
  if (useHeld(connection !== "open", QUIET_MS))
    return (
      <OldBanner
        away={connection === "away"}
        text={told?.kind === "lost" ? t("finds.lost") : t("job.old")}
      />
    );
  const why = notAnewWords(t, trouble);
  if (why === undefined) return null;
  if (!why.again) return <Banner icon={MonitorUp} tone="attention" text={why.text} />;
  return (
    <Banner icon={CircleAlert} tone="attention" text={why.text}>
      <Button label={t("action.again")} onPress={open.again} />
    </Banner>
  );
}

/** How many of the ticked jobs were left out meanwhile. */
export function TicksGone({ count, open }: { readonly count: number; readonly open: OpenLook }) {
  const { t } = useTranslation();
  if (count === 0) return null;
  return (
    <Banner
      icon={CircleAlert}
      tone="attention"
      text={t("findJobs.look.tickGone", { count, n: String(count) })}
      onClose={open.heard}
    />
  );
}

interface PinnedProps extends Omit<ToldProps, "told"> {
  readonly connection: Connection;
  readonly shown: LookShown;
}

/** What stays over a search: that it may be old, that a press is on its way, or what came of one. */
export function LookPinned({ connection, shown, ...rest }: PinnedProps) {
  const { t } = useTranslation();
  const { look, sending, told, tickGone } = shown;
  const closed = useHeld(connection !== "open", QUIET_MS);
  const slow = useHeld(sending !== undefined, QUIET_MS);
  const lost = told?.kind === "lost";
  if (look === undefined) return null;
  return (
    <>
      <MayBeOld {...{ connection, shown }} open={rest.open} />
      {slow ? <Banner text={t("job.sending")} /> : null}
      {told === undefined || (closed && lost) ? null : <Told {...rest} told={told} />}
      <TicksGone count={tickGone} open={rest.open} />
    </>
  );
}
