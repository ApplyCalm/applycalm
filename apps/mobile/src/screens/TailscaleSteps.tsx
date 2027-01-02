// How a person who never used Tailscale sets it up, in the order of the computer's own guide, with
// the button that leads to it in this phone's store under the step that needs it.
import { TAILSCALE_PAGES } from "@applycalm/core/phone-link/tailscale-pages";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Platform, View } from "react-native";
import { Button } from "../parts/Button.tsx";
import { Said } from "../parts/Said.tsx";
import { Words } from "../parts/Words.tsx";
import { useLanguage } from "../theme/look.tsx";
import { SPACE } from "../theme/tokens.ts";
import { LOCALE } from "../when.ts";
import { tailscaleSteps } from "./away-words.ts";

const STORE = Platform.OS === "ios" ? TAILSCALE_PAGES.iPhone : TAILSCALE_PAGES.android;

function OpenStore() {
  const { t } = useTranslation();
  const [failed, setFailed] = useState(false);
  const opens = async () => {
    setFailed(false);
    const [{ status }] = await Promise.allSettled([Linking.openURL(STORE)]);
    setFailed(status === "rejected");
  };
  return (
    <>
      <Button
        label={Platform.OS === "ios" ? t("help.tailscale.appStore") : t("help.tailscale.playStore")}
        onPress={() => void opens()}
      />
      {failed ? <Said tone="danger">{t("help.tailscale.notOpened")}</Said> : null}
    </>
  );
}

export function TailscaleSteps() {
  const { t } = useTranslation();
  const numbers = new Intl.NumberFormat(LOCALE[useLanguage()]);
  return (
    <View style={{ gap: SPACE.m }}>
      {tailscaleSteps(t).map(({ step, words }, at) => (
        <View key={step} style={{ gap: SPACE.s }}>
          <View accessible style={{ flexDirection: "row", gap: SPACE.s }}>
            <Words tone="inkMuted" level>
              {numbers.format(at + 1)}
            </Words>
            <Words fills>{words}</Words>
          </View>
          {step === "phone" ? <OpenStore /> : null}
        </View>
      ))}
    </View>
  );
}
