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

/** Opens Tailscale's page in this phone's store, where the person gets it or opens it. */
export function OpenStore() {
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
      {tailscaleSteps(t).map(({ step, words, afterButton }, at) => {
        const number = numbers.format(at + 1);
        return (
          <View key={step} style={{ flexDirection: "row", gap: SPACE.s }}>
            {/* A screen reader says it with the words beside it. */}
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <Words tone="inkMuted" level>
                {number}
              </Words>
            </View>
            <View style={{ flex: 1, gap: SPACE.s }}>
              <Words accessibilityLabel={`${number}. ${words}`}>{words}</Words>
              {step === "phone" ? <OpenStore /> : null}
              {afterButton === undefined ? null : <Words>{afterButton}</Words>}
            </View>
          </View>
        );
      })}
    </View>
  );
}
