// A file on its way from the phone, and why the computer did not take one, as the page of a CV and that
// of a new one show them.
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Square from "lucide-react-native/icons/square";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { isolated } from "../../isolated.ts";
import { canStop, type FileSent } from "../../jobs/cv-file.ts";
import { Button } from "../../parts/Button.tsx";
import { Icon } from "../../parts/Icon.tsx";
import type { Mark } from "../../parts/Marked.tsx";
import { Progress } from "../../parts/Progress.tsx";
import { Said } from "../../parts/Said.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { useOverKeyboard } from "../../parts/use-over-keyboard.ts";
import { Words } from "../../parts/Words.tsx";
import { useBeside } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { useLink } from "../../use.ts";
import { filled, howFar } from "./file-words.ts";

/** The person's own Stop is no fault. */
const markOf = (stopped: boolean): Mark =>
  stopped
    ? { icon: Square, tone: "inkMuted", full: true }
    : { icon: CircleAlert, tone: "attention" };

interface WhyNotProps {
  readonly text: string;
  /** The person stopped it themselves. */
  readonly stopped: boolean;
}

/** Why no file was added. The page moves to it, as the phone's own box can leave it out of sight. */
export function WhyNot({ text, stopped }: WhyNotProps) {
  const beside = useBeside();
  const { part, brings } = useOverKeyboard();
  useEffect(() => {
    // Whoever pressed Stop has the card before them.
    if (!stopped) brings();
  }, [stopped, brings]);
  return (
    <View
      ref={part}
      collapsable={false}
      style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.s }}
    >
      <Icon {...markOf(stopped)} before={beside === "row" ? "body" : undefined} />
      <Said fills={beside === "row"}>{text}</Said>
    </View>
  );
}

interface SendingProps {
  readonly sent: FileSent;
  readonly onStop: () => void;
}

/** The file on its way, how far it is, and the way to stop it. */
export function Sending({ sent, onStop }: SendingProps) {
  const { t } = useTranslation();
  const beside = useBeside();
  const view = useLink();
  const connected = view.state === "paired" && view.connection === "open";
  const { step, name } = sent;
  // Nothing tells how far these are, so a turning mark says that they go on.
  const turns = step === "reads" || (connected && (step === "last" || step === "looks"));
  return (
    <View style={{ gap: SPACE.m }}>
      <Said weight="strong">{t("cvs.file.sending", { file: isolated(name) })}</Said>
      {step === "reads" || step === "looks" ? null : <Progress share={filled(sent)} />}
      <View style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.s }}>
        {turns ? <Spinner before="small" /> : null}
        <Words size="small" tone="inkMuted" fills={beside === "row"}>
          {howFar(t, sent, connected)}
        </Words>
      </View>
      {canStop(sent) ? <Button label={t("cvs.file.stop")} onPress={onStop} /> : null}
    </View>
  );
}
