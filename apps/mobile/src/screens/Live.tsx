import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import AppWindow from "lucide-react-native/icons/app-window";
import EyeOff from "lucide-react-native/icons/eye-off";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { Screens } from "../screens.ts";
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import { endedOf, lineOf } from "@applycalm/core/phone-side/live/line";
import type { PageShown } from "@applycalm/core/phone-side/live/page-shown";
import { siteHere } from "@applycalm/core/phone-side/live/site-here";
import { landing } from "../phone.ts";
import { Banner } from "../parts/Banner.tsx";
import { Button } from "../parts/Button.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { useKeyboard } from "../parts/use-keyboard.ts";
import { useScreenReader } from "../parts/use-screen-reader.ts";
import { useColours } from "../theme/look.tsx";
import { HAIRLINE } from "../theme/tokens.ts";
import { type JobNow, QUIET_MS, useHeld, useJob, useLink, useLivePage } from "../use.ts";
import { AppliedNotice } from "./application/AppliedNotice.tsx";
import { AddressBar } from "./live/AddressBar.tsx";
import { appliedNow, formReady, heldOn, wentOut } from "@applycalm/core/phone-side/waits";
import { ControlBar } from "./live/ControlBar.tsx";
import { LiveSheet, type Over } from "./live/LiveSheet.tsx";
import { noPageOf } from "./live/no-page.ts";
import { Offline } from "./live/Offline.tsx";
import type { SiteAsk } from "./live/AskSite.tsx";
import { PageField } from "./live/PageField.tsx";
import { PagePicture } from "./live/PagePicture.tsx";
import { NextNeed } from "./NextNeed.tsx";
import { toApplication } from "./to-application.ts";
import { Away, isOutdated, OutdatedNotice } from "./Unreached.tsx";

type Props = NativeStackScreenProps<Screens, "live">;

interface NoPageProps extends Props {
  readonly gone: boolean;
  readonly job: PhoneJob | undefined;
}

/** The way back, and on to the next application that waits once this one does not. */
function NoPage({ gone, job, navigation, route }: NoPageProps) {
  const { t } = useTranslation();
  const back = (
    <Button label={t("live.back")} onPress={() => navigation.popTo("application", route.params)} />
  );
  const says = noPageOf(job, gone);
  return (
    <Page>
      {says === "applied" ? (
        <AppliedNotice>{back}</AppliedNotice>
      ) : (
        <Notice
          icon={AppWindow}
          tone="inkMuted"
          title={says === "gone" ? t("live.gone") : t("browser.noPage")}
          help={says === "gone" ? t("live.goneHelp") : t("live.noneHelp")}
        >
          {back}
        </Notice>
      )}
      <NextNeed
        after={job}
        onOpen={(application) =>
          navigation.dispatch(toApplication(application, route.params.application))
        }
      />
    </Page>
  );
}

/** The form of the page on show that waits for Send it. */
function useHeldForm(page: LivePage, job: PhoneJob | undefined, { tab, sent }: PageShown) {
  const form = heldOn(job, tab?.id, sent);
  const held = form?.form;
  // The page takes no more text, and Send it stands where the keys were.
  useEffect(() => {
    if (held !== undefined) page.stopsTyping();
  }, [held, page]);
  return form;
}

interface Around {
  readonly ready: boolean;
  readonly held: boolean;
  readonly job: PhoneJob | undefined;
}

/** A page draws within a second or two, also over a slow connection. */
const LATE_MS = 10_000;

/** The line under the page. */
function useLine(shown: PageShown, { job, ...around }: Around) {
  const asks = useHeld(shown.asking !== undefined, QUIET_MS);
  const waits = around.ready && (shown.drawn === undefined || shown.old);
  const late = useHeld(waits, LATE_MS, shown.tab?.id);
  return lineOf({
    ...shown,
    ...around,
    asks,
    ended: endedOf(shown.bar),
    working: typeof job?.turn === "number",
    drawn: shown.drawn !== undefined,
    late,
    review: job !== undefined && formReady(job),
    wentOut: wentOut(job, shown.tab?.id),
  });
}

/** Puts the company of `job` in the bar at the top, once the computer named one. */
function useCompany(job: PhoneJob | undefined, navigation: Props["navigation"]) {
  const { t } = useTranslation();
  const title = job?.company ?? t("live.title");
  useEffect(() => navigation.setOptions({ title }), [navigation, title]);
  return job;
}

interface Asking {
  /** Whether a form waits for its Send it, which comes first and has the one main button. */
  readonly held: boolean;
  readonly leaves: () => void;
}

/** The site card's question, and back to the application with its answer, where the rest shows. */
function askOf(now: JobNow, shown: PageShown, { held, leaves }: Asking): SiteAsk | undefined {
  const { job, open, old, sending } = now;
  const site = siteHere(job?.site ?? null, shown);
  if (job === undefined || site === undefined || held) return undefined;
  const { domain, asked } = site;
  const answers = (confirmed: boolean) => {
    void open.press({
      name: "answerSite",
      input: { application: job.application, domain, asked, confirmed },
    });
    leaves();
  };
  return { site, off: old || sending !== undefined, answers };
}

/** Whether no page is left: at once where the form arrived. After one that closed for another reason
 * the screen waits a moment, as the next may follow. */
function useEmpty({ tabs }: PageShown, job: JobNow["job"]): boolean {
  const none = tabs?.length === 0;
  const held = useHeld(none, QUIET_MS);
  return held || (none && job !== undefined && appliedNow(job));
}

/** One application's page, live from the computer, which the person can take and use. */
export function Live({ route, navigation }: Props) {
  const { t } = useTranslation();
  const colours = useColours();
  const view = useLink();
  const { application } = route.params;
  const { page, shown } = useLivePage(application);
  const now = useJob(application);
  const job = useCompany(now.job, navigation);
  const keyboard = useKeyboard();
  const reader = useScreenReader();
  const [over, setOver] = useState<Over>();
  const form = useHeldForm(page, job, shown);
  // A list has a search of its own, and its sheet makes the room for that.
  const under = shown.list === undefined ? keyboard : { up: false, room: 0 };
  const connection = view.state === "paired" ? view.connection : "away";
  const open = connection === "open";
  const closed = useHeld(!open, QUIET_MS);
  const line = useLine(shown, { ready: open, held: form !== undefined, job });
  useEffect(() => page.drewLine(line));
  const empty = useEmpty(shown, job);
  if (isOutdated(connection))
    return (
      <Page>
        <OutdatedNotice app={connection} />
      </Page>
    );
  if (shown.drawn === undefined && connection === "away")
    return (
      <Page>
        <Away />
      </Page>
    );
  if (empty) return <NoPage gone={shown.gone} {...{ job, route, navigation }} />;
  const ready = open && shown.asking === undefined;
  const leaves = () => navigation.popTo("application", route.params);
  return (
    <View
      // The second press of a double one on a sheet is meant for the sheet.
      onStartShouldSetResponderCapture={landing.holds}
      style={{ flex: 1, paddingBottom: under.room, backgroundColor: colours.sunken }}
    >
      {closed ? <Offline away={connection === "away"} /> : null}
      {reader ? <Banner icon={EyeOff} text={t("live.reader")} /> : null}
      <View style={{ height: HAIRLINE, backgroundColor: colours.line }} />
      <AddressBar
        {...{ page, shown }}
        {...{ ready, closed }}
        held={form !== undefined}
        onTabs={() => setOver("tabs")}
      />
      <PagePicture {...{ page, shown }} typing={keyboard.up || shown.typing !== undefined} />
      <ControlBar
        {...{ page, shown, ready, closed, line }}
        ask={askOf(now, shown, { held: form !== undefined, leaves })}
        raised={under.up}
        onSend={form && (() => setOver({ form: form.form }))}
      />
      <PageField page={page} typing={shown.typing} secret={shown.secret} />
      <LiveSheet {...{ page, shown, form, over }} onOver={() => setOver(undefined)} />
    </View>
  );
}
