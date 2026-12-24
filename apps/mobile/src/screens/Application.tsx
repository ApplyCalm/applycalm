import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { TFunction } from "i18next";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import CircleCheck from "lucide-react-native/icons/circle-check";
import Monitor from "lucide-react-native/icons/monitor";
import Square from "lucide-react-native/icons/square";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { Screens } from "../app.tsx";
import type { Connection } from "../link/phone-link.ts";
import { Banner } from "../parts/Banner.tsx";
import { Button } from "../parts/Button.tsx";
import { Card } from "../parts/Card.tsx";
import { Initial } from "../parts/Initial.tsx";
import { Marked } from "../parts/Marked.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { Spinner } from "../parts/Spinner.tsx";
import { Words } from "../parts/Words.tsx";
import { useBeside } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { QUIET_MS, useHeld, useJob, useLink } from "../use.ts";
import type { CardOf } from "./application/card.ts";
import { History } from "./application/History.tsx";
import { QuestionCard } from "./application/QuestionCard.tsx";
import { SiteCard } from "./application/SiteCard.tsx";
import { StoppedCard } from "./application/StoppedCard.tsx";
import { ToldBanner } from "./application/Told.tsx";
import { onComputerOnly, quiet, stopped, waitsNow } from "./application/waits.ts";
import type { Need } from "./need-lines.ts";
import { needMark, needWords } from "./need-words.ts";
import { Away, isOutdated, OldBanner, OutdatedNotice } from "./Unreached.tsx";

/** What waits, as the list says it, but for a site that is not the employer's own, and how many
 * questions there are when a second one lies below the first. */
function headWords(t: TFunction, { questions, site }: PhoneJob, waits: Need["kind"]): string {
  if (waits === "site" && (site?.board === true || site?.framed === true)) return t("job.site");
  if (waits === "question" && questions.length > 1)
    return t("job.questions", { number: questions.length });
  return needWords(t, waits);
}

/** The role, the company and what the application waits for. */
function Head({ job }: { readonly job: PhoneJob }) {
  const { t } = useTranslation();
  const { company, role } = job;
  const waits = waitsNow(job);
  const beside = useBeside();
  return (
    <View style={{ gap: SPACE.m }}>
      <View style={{ flexDirection: beside, gap: SPACE.m }}>
        <Initial company={company} />
        <View style={{ flexGrow: 1, flexShrink: 1 }}>
          <Words size="title" weight="medium" heading>
            {role ?? company ?? t("needs.newApplication")}
          </Words>
          {role === null || company === null ? null : <Words tone="inkMuted">{company}</Words>}
        </View>
      </View>
      {waits === null ? null : (
        <Marked {...needMark(waits)} size="body" text={headWords(t, job, waits)} />
      )}
    </View>
  );
}

/** The agent at work, and Stop once there is a turn to stop. */
function Working({ job: { application, turn }, open, off }: CardOf) {
  const { t } = useTranslation();
  const beside = useBeside();
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <View style={{ flexDirection: beside, gap: SPACE.m }}>
          <Spinner />
          <Words fills={beside === "row"}>
            {turn === null ? t("job.starting") : t("announce.working")}
          </Words>
        </View>
        {turn === null ? null : (
          <Button
            icon={Square}
            full
            label={t("composer.stop")}
            disabled={off}
            onPress={() =>
              void open.press({ name: "stopJob", input: { application, turnId: turn } })
            }
          />
        )}
      </View>
    </Card>
  );
}

/** The next turn waits in the line for the agent at work, and the person can take it out. */
function InLine({ job: { application }, open, off }: CardOf) {
  const { t } = useTranslation();
  return (
    <Card>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <Marked {...needMark("inLine")} size="body" text={needWords(t, "inLine")} />
        <Button
          full
          label={t("line.remove")}
          disabled={off}
          onPress={() => void open.press({ name: "stopJob", input: { application, inLine: true } })}
        />
      </View>
    </Card>
  );
}

function OnComputer({ text }: { readonly text: string }) {
  return (
    <Card>
      <View style={{ padding: SPACE.l }}>
        <Marked icon={Monitor} tone="inkMuted" size="body" text={text} />
      </View>
    </Card>
  );
}

/** A card for each thing the phone can answer, and a line for what only the computer answers. */
function Cards(props: CardOf) {
  const { t } = useTranslation();
  const { job } = props;
  return (
    <>
      {job.questions.map((asked) => (
        <QuestionCard key={asked.number} {...props} asked={asked} />
      ))}
      {job.site === null ? null : <SiteCard key={job.site.asked} {...props} site={job.site} />}
      {stopped(job) ? <StoppedCard {...props} /> : null}
      {job.waits === "ready" ? <OnComputer text={t("job.ready")} /> : null}
      {onComputerOnly(job) ? <OnComputer text={t("job.onComputer")} /> : null}
      {job.inLine === true ? <InLine {...props} /> : null}
      {job.busy && job.inLine !== true ? <Working {...props} /> : null}
      {quiet(job) ? (
        <Notice
          icon={CircleCheck}
          tone="success"
          title={t("job.quiet")}
          help={t("job.quietHelp")}
        />
      ) : null}
    </>
  );
}

function Opening() {
  const { t } = useTranslation();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t("job.loading")}>
      <Spinner />
    </View>
  );
}

function Missing() {
  const { t } = useTranslation();
  return (
    <Notice
      icon={CircleAlert}
      tone="attention"
      title={t("job.missing")}
      help={t("job.missingHelp")}
    />
  );
}

type JobNow = ReturnType<typeof useJob>;

/** What stays over the application: that it is old, what became of a press, or that one is sent. */
function Pinned({ now, connection }: { readonly now: JobNow; readonly connection: Connection }) {
  const { t } = useTranslation();
  const closed = useHeld(connection !== "open", QUIET_MS);
  const slow = useHeld(now.sending !== undefined && connection === "open", QUIET_MS);
  const away = connection === "away";
  // A press the lost connection took with it tells of both, so one banner says so.
  if (closed && now.told === "lost")
    return away ? <OldBanner away text={t("job.told.lost")} /> : <ToldBanner told="lost" />;
  return (
    <>
      {closed ? <OldBanner away={away} text={t("job.old")} /> : null}
      {slow ? <Banner text={t("job.sending")} /> : null}
      {now.told === undefined ? null : (
        <ToldBanner told={now.told} onClose={now.told === "lost" ? undefined : now.open.heard} />
      )}
    </>
  );
}

/** One application: what waits for the person in it, their answer, and what happened before. */
export function Application({ route }: NativeStackScreenProps<Screens, "application">) {
  const view = useLink();
  const now = useJob(route.params.application);
  const connection = view.state === "paired" ? view.connection : "away";
  if (isOutdated(connection))
    return (
      <Page>
        <OutdatedNotice app={connection} />
      </Page>
    );
  const { job, open, old, missing, sending } = now;
  if (job === undefined)
    return <Page>{missing ? <Missing /> : connection === "away" ? <Away /> : <Opening />}</Page>;
  return (
    <Page pinned={<Pinned {...{ now, connection }} />}>
      <Head job={job} />
      <Cards
        {...{ job, open }}
        off={old || sending !== undefined}
        sending={sending !== undefined}
      />
      {job.history === undefined ? null : <History past={job.history} />}
    </Page>
  );
}
