import type { PhoneCv } from "@applycalm/core/phone-link/cvs";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { isolated } from "../../isolated.ts";
import type { FileSent } from "../../jobs/cv-file.ts";
import { pickFile } from "../../native/pick-file.ts";
import { Button } from "../../parts/Button.tsx";
import { Icon } from "../../parts/Icon.tsx";
import { Progress } from "../../parts/Progress.tsx";
import { Question } from "../../parts/Question.tsx";
import { Said } from "../../parts/Said.tsx";
import { Words } from "../../parts/Words.tsx";
import { link } from "../../phone.ts";
import { useBeside } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import type { CvNow } from "../../use.ts";
import { howFar, MOST_MB, whyNoFile } from "./file-words.ts";

function WhyNot({ text }: { readonly text: string }) {
  const beside = useBeside();
  return (
    <View style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.s }}>
      <Icon icon={CircleAlert} tone="attention" before={beside === "row" ? "body" : undefined} />
      <Said fills={beside === "row"}>{text}</Said>
    </View>
  );
}

interface SendingProps {
  readonly sent: FileSent;
  readonly onStop: () => void;
}

/** The file on its way, how far it is, and the way to stop it. */
function Sending({ sent, onStop }: SendingProps) {
  const { t } = useTranslation();
  return (
    <View style={{ gap: SPACE.m }}>
      <Said weight="strong">{t("cvs.file.sending", { file: isolated(sent.name) })}</Said>
      <Progress share={sent.share} />
      <Words size="small" tone="inkMuted">
        {howFar(t, sent)}
      </Words>
      {sent.step === "last" ? null : <Button label={t("cvs.file.stop")} onPress={onStop} />}
    </View>
  );
}

interface OwnFileProps {
  readonly cv: PhoneCv;
  readonly now: CvNow;
  /** Nothing can be pressed: the CV is old, or another press is under way. */
  readonly off: boolean;
}

/** The way to give the CV a file from this phone. It asks first when that takes another's place. */
export function OwnFile({ cv: { file, mark }, now, off }: OwnFileProps) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const [picking, setPicking] = useState(false);
  /** The CV whose file the person said yes to replace. */
  const [agreed, setAgreed] = useState<string>();
  const { open, told, sending } = now;
  if (sending === "file" && now.file !== undefined)
    return <Sending sent={now.file} onStop={open.stopFile} />;
  if (!off && !link.carries("addCvOwnFile"))
    return (
      <Words size="small" tone="inkMuted">
        {t("cvs.file.tooOld")}
      </Words>
    );
  const pick = async () => {
    setPicking(true);
    // The box opens over the question, as an iPhone shows none over a sheet on its way out.
    const picked = await pickFile().catch(() => "unread" as const);
    setPicking(false);
    setAsking(false);
    await open.give(picked, mark);
  };
  const why = whyNoFile(t, told);
  // After a file that was not added they pick again, with no second yes while the CV is the same.
  const asks = file !== undefined && (why === undefined || agreed !== mark);
  const first = file === undefined ? t("cvs.file.add") : t("cvs.file.replace");
  return (
    <View style={{ gap: SPACE.m }}>
      {why === undefined ? null : <WhyNot text={why} />}
      <Button
        label={why === undefined ? first : t("cvs.file.choose")}
        disabled={off || picking}
        onPress={() => (asks ? setAsking(true) : void pick())}
      />
      <Words size="small" tone="inkMuted">
        {t("cvs.file.kinds", { size: MOST_MB })}
      </Words>
      {asking && file !== undefined ? (
        <Question
          title={t("cvs.file.replaceAsk", { file: isolated(file.name) })}
          help={t("cvs.file.replaceHelp")}
          yes={t("cvs.file.choose")}
          onYes={() => {
            setAgreed(mark);
            if (!picking) void pick();
          }}
          onNo={() => setAsking(false)}
        />
      ) : null}
    </View>
  );
}
