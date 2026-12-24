import type { TFunction } from "i18next";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Download from "lucide-react-native/icons/download";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import ScanQrCode from "lucide-react-native/icons/scan-qr-code";
import { useTranslation } from "react-i18next";
import { Linking } from "react-native";
import type { PairingFailure } from "../link/phone-link.ts";
import { Button } from "../parts/Button.tsx";
import { Notice } from "../parts/Notice.tsx";
import { Page } from "../parts/Page.tsx";
import { link } from "../phone.ts";

interface Told {
  readonly title: string;
  readonly help: string;
}

const told = (t: TFunction): Readonly<Record<PairingFailure, Told>> => ({
  unreachable: { title: t("failed.unreachable"), help: t("failed.unreachableHelp") },
  wrongComputer: { title: t("failed.wrongComputer"), help: t("failed.wrongComputerHelp") },
  codeRefused: { title: t("failed.codeRefused"), help: t("failed.codeRefusedHelp") },
  refused: { title: t("failed.refused"), help: t("failed.refusedHelp") },
  lost: { title: t("failed.lost"), help: t("failed.lostHelp") },
  notSaved: { title: t("failed.notSaved"), help: t("failed.notSavedHelp") },
  updatePhone: { title: t("failed.updatePhone"), help: t("failed.updatePhoneHelp") },
  updateComputer: { title: t("failed.updateComputer"), help: t("failed.updateComputerHelp") },
});

/** Why the phone is not connected, and the next step. */
export function PairingFailed({ why }: { readonly why: PairingFailure }) {
  const { t } = useTranslation();
  // The code was never sent, so it still works.
  const again = why === "unreachable";
  // A new code changes nothing before the update, so it is no main button.
  const update = why === "updatePhone" || why === "updateComputer";
  const look = update
    ? ({ icon: Download, tone: "attention" } as const)
    : ({ icon: CircleAlert, tone: "danger" } as const);
  return (
    <Page>
      <Notice {...look} {...told(t)[why]}>
        {again ? (
          <>
            <Button
              kind="main"
              icon={RotateCw}
              label={t("action.again")}
              onPress={() => link.front()}
            />
            <Button label={t("action.phoneSettings")} onPress={() => void Linking.openSettings()} />
          </>
        ) : null}
        {again || update ? (
          <Button label={t("failed.newCode")} onPress={() => link.stopPairing()} />
        ) : (
          <Button
            kind="main"
            icon={ScanQrCode}
            label={t("failed.newCode")}
            onPress={() => link.stopPairing()}
          />
        )}
      </Notice>
    </Page>
  );
}
