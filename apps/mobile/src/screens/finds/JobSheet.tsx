import type { PhoneFound } from "@applycalm/core/phone-link/find-jobs";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, ScrollView, View } from "react-native";
import type { OpenLook } from "../../finds/open-look.ts";
import { isolated } from "../../isolated.ts";
import { Button } from "../../parts/Button.tsx";
import { Quoted } from "../../parts/Quoted.tsx";
import { Said } from "../../parts/Said.tsx";
import { Sheet } from "../../parts/Sheet.tsx";
import { SheetTitle } from "../../parts/SheetTitle.tsx";
import { Words } from "../../parts/Words.tsx";
import { useBeside, useLanguage } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { SheetCancel, SheetHead } from "../live/sheet-ends.tsx";
import { aboutWords } from "./job-words.ts";

interface PlaceProps {
  readonly at: PhoneFound["sites"][number];
}

/** Where the job is, whole, with the way to look at it on this phone. */
function Place({ at: { site, address } }: PlaceProps) {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const opens = async () => {
    setFailed(false);
    const [{ status }] = await Promise.allSettled([Linking.openURL(address)]);
    setFailed(status === "rejected");
  };
  // The computer gives addresses of the web alone. Any other would open another app.
  const isWeb = /^https?:\/\//.test(address);
  return (
    <View style={{ gap: SPACE.m }}>
      <Quoted title={t("site.address")} {...{ site }} text={address} />
      {failed ? <Said tone="danger">{t("finds.openFailed")}</Said> : null}
      <Button
        label={t("finds.openHere")}
        hint={t("finds.openHereHint")}
        disabled={!isWeb}
        onPress={() => void opens()}
      />
    </View>
  );
}

interface JobSheetProps {
  readonly job: PhoneFound;
  readonly open: OpenLook;
  readonly off: boolean;
  readonly onClose: () => void;
}

/** What the person can do with one job besides ticking it: look at its page, or say no to it. */
export function JobSheet({ job, open, off, onClose }: JobSheetProps) {
  const { t } = useTranslation();
  const language = useLanguage();
  const roomy = useBeside() === "row";
  const { id, title, no, application, sites } = job;
  const says = (to: boolean) => () => {
    onClose();
    void open.press({ kind: "no", job: id, title, no: to });
  };
  const head = (
    <SheetHead>
      <View>
        <SheetTitle>{title}</SheetTitle>
        <Words tone="inkMuted">{aboutWords(t, job, language)}</Words>
      </View>
    </SheetHead>
  );
  const done = <SheetCancel label={t("finds.done")} onClose={onClose} />;
  return (
    <Sheet onClose={onClose}>
      {roomy ? head : null}
      <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        {roomy ? null : head}
        <View style={{ gap: SPACE.l, padding: SPACE.xl, paddingVertical: SPACE.l }}>
          {sites.map((at) => (
            <Place key={at.site} at={at} />
          ))}
          {application !== null ? null : no ? (
            <Button
              label={t("findAgain.undo")}
              hint={t("findAgain.undoNamed", { title: isolated(title) })}
              disabled={off}
              onPress={says(false)}
            />
          ) : (
            <Button
              label={t("finds.notForMe")}
              hint={t("findAgain.no", { title: isolated(title) })}
              disabled={off}
              onPress={says(true)}
            />
          )}
        </View>
        {roomy ? null : done}
      </ScrollView>
      {roomy ? done : null}
    </Sheet>
  );
}
