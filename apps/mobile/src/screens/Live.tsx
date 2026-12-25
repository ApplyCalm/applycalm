import type { PhoneJob } from "@applycalm/core/phone-link/job";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import AppWindow from "lucide-react-native/icons/app-window";
import EyeOff from "lucide-react-native/icons/eye-off";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { Screens } from "../app.tsx";
import type { LivePage } from "../live/live-page.ts";
import { endedOf, lineOf } from "../live/line.ts";
import type { PageShown } from "../live/page-shown.ts";
import { landing } from "../phone.ts";
import { Banner } from "../parts/Banner.tsx";
import { Button } from "../parts/Button.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { useKeyboard } from "../parts/use-keyboard.ts";
import { useScreenReader } from "../parts/use-screen-reader.ts";
import { useColours } from "../theme/look.tsx";
import { HAIRLINE } from "../theme/tokens.ts";
import { QUIET_MS, useHeld, useJob, useLink, useLivePage } from "../use.ts";
import { AddressBar } from "./live/AddressBar.tsx";
import { formReady, heldOn, leadsOn } from "./application/waits.ts";
import { ControlBar } from "./live/ControlBar.tsx";
import { LiveSheet, type Over } from "./live/LiveSheet.tsx";
import { PageField } from "./live/PageField.tsx";
import { PagePicture } from "./live/PagePicture.tsx";
import { NextNeed } from "./NextNeed.tsx";
import { Away, isOutdated, OldBanner, OutdatedNotice } from "./Unreached.tsx";

type Props = NativeStackScreenProps<Screens, "live">;

interface NoPageProps extends Props {
  readonly gone: boolean;
  readonly job: PhoneJob | undefined;
}

/** The way back, and on to the next application that waits once this one does not. */
function NoPage({ gone, job, route, navigation }: NoPageProps) {
  const { t } = useTranslation();
  return (
    <Page>
      <Notice
        icon={AppWindow}
        tone="inkMuted"
        title={gone ? t("live.gone") : t("browser.noPage")}
        help={gone ? t("live.goneHelp") : t("live.noneHelp")}
      >
        <Button label={t("live.back")} onPress={() => navigation.goBack()} />
      </Notice>
      {job !== undefined && !leadsOn(job) ? null : (
        <NextNeed
          after={route.params.application}
          onOpen={(application) => navigation.popTo("application", { application })}
        />
      )}
    </Page>
  );
}

/** The form of `tab` that waits for Send it. */
function useHeldForm(page: LivePage, job: PhoneJob | undefined, tab: number | undefined) {
  const form = heldOn(job, tab);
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
  readonly reader: boolean;
}

/** The line under the page. */
function useLine(shown: PageShown, { job, ...around }: Around) {
  const asks = useHeld(shown.asking !== undefined, QUIET_MS);
  return lineOf({
    ...shown,
    ...around,
    asks,
    ended: endedOf(shown.bar),
    working: typeof job?.turn === "number",
    drawn: shown.drawn !== undefined,
    review: job !== undefined && formReady(job),
  });
}

/** One application's page, live from the computer, which the person can take and use. */
export function Live({ route, navigation }: Props) {
  const { t } = useTranslation();
  const colours = useColours();
  const view = useLink();
  const { application } = route.params;
  const { page, shown } = useLivePage(application);
  const { job } = useJob(application);
  const keyboard = useKeyboard();
  const reader = useScreenReader();
  const [over, setOver] = useState<Over>();
  const form = useHeldForm(page, job, shown.tab?.id);
  // A list has a search of its own, and its sheet makes the room for that.
  const under = shown.list === undefined ? keyboard : { up: false, room: 0 };
  const connection = view.state === "paired" ? view.connection : "away";
  const open = connection === "open";
  const closed = useHeld(!open, QUIET_MS);
  const line = useLine(shown, { ready: open, held: form !== undefined, job, reader });
  const empty = useHeld(shown.tabs?.length === 0, QUIET_MS);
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
  return (
    <View
      // The second press of a double one on a sheet is meant for the sheet.
      onStartShouldSetResponderCapture={landing.holds}
      style={{ flex: 1, paddingBottom: under.room, backgroundColor: colours.surface }}
    >
      {closed ? <OldBanner away={connection === "away"} text={t("live.old")} /> : null}
      {reader ? <Banner icon={EyeOff} text={t("live.reader")} /> : null}
      <View style={{ height: HAIRLINE, backgroundColor: colours.line }} />
      <AddressBar
        {...{ page, shown }}
        drives={ready && shown.yours}
        held={form !== undefined}
        onTabs={() => setOver("tabs")}
      />
      <PagePicture {...{ page, shown }} typing={keyboard.up || shown.typing !== undefined} />
      <ControlBar
        {...{ page, shown, ready, line }}
        raised={under.up}
        onSend={form && (() => setOver({ form: form.form }))}
      />
      <PageField page={page} typing={shown.typing} secret={shown.secret} />
      <LiveSheet {...{ page, shown, form, over }} onOver={() => setOver(undefined)} />
    </View>
  );
}
