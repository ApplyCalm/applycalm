import CircleAlert from "lucide-react-native/icons/circle-alert";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../parts/Button.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { Said } from "../parts/Said.tsx";
import { link } from "../phone.ts";
import { SettingsRow } from "./settings/SettingsRow.tsx";

/** The phone's safe did not give back the computer it holds. */
export function Unreadable() {
  const { t } = useTranslation();
  const [notDone, setNotDone] = useState(false);
  return (
    <Page>
      <Notice
        icon={CircleAlert}
        tone="danger"
        title={t("unreadable.title")}
        help={t("unreadable.help")}
      >
        {notDone ? <Said tone="danger">{t("unreadable.notDone")}</Said> : null}
        <Button kind="main" label={t("action.again")} onPress={() => void link.start()} />
        <Button
          label={t("unreadable.startOver")}
          onPress={() => void link.forget().catch(() => setNotDone(true))}
        />
      </Notice>
      <SettingsRow />
    </Page>
  );
}
