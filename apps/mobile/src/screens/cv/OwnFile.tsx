import type { PhoneCv } from "@applycalm/core/phone-link/cvs";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Square from "lucide-react-native/icons/square";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { isolated } from "../../isolated.ts";
import { canStop, type FileSent } from "../../jobs/cv-file.ts";
import type { CvTold } from "../../jobs/open-cv.ts";
import { pickFile } from "../../native/pick-file.ts";
import { Button } from "../../parts/Button.tsx";
import { Icon } from "../../parts/Icon.tsx";
import type { Mark } from "../../parts/Marked.tsx";
import { Progress } from "../../parts/Progress.tsx";
import { Question } from "../../parts/Question.tsx";
import { Said } from "../../parts/Said.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { useOverKeyboard } from "../../parts/use-over-keyboard.ts";
import { Words } from "../../parts/Words.tsx";
import { link } from "../../phone.ts";
import { useBeside } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { type CvNow, useFileOnItsWay, useLink } from "../../use.ts";
import { fileCard, filled, howFar, MOST_MB, whyNoFile } from "./file-words.ts";

/** The person's own Stop is no fault. */
const markOf = (told: CvTold | undefined): Mark =>
  told === "fileStopped"
    ? { icon: Square, tone: "inkMuted", full: true }
    : { icon: CircleAlert, tone: "attention" };

interface WhyNotProps {
  readonly text: string;
  readonly told: CvTold | undefined;
}

/** Why no file was added. The page moves to it, as the phone's own box can leave it out of sight. */
function WhyNot({ text, told }: WhyNotProps) {
  const beside = useBeside();
  const { part, brings } = useOverKeyboard();
  useEffect(() => {
    // Whoever pressed Stop has the card before them.
    if (told !== "fileStopped") brings();
  }, [told, brings]);
  return (
    <View
      ref={part}
      collapsable={false}
      style={{ flexDirection: beside, alignItems: "flex-start", gap: SPACE.s }}
    >
      <Icon {...markOf(told)} before={beside === "row" ? "body" : undefined} />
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

/** The phone's own box for picking a file, which opens once however often it is asked for. */
function usePick({ open }: CvNow, mark: string, onClosed: () => void) {
  const { t } = useTranslation();
  const openedRef = useRef(false);
  const [picking, setPicking] = useState(false);
  const pick = async () => {
    // A second press can come before the button is off.
    if (openedRef.current) return;
    openedRef.current = true;
    setPicking(true);
    // The box opens over the question, as an iPhone shows none over a sheet on its way out.
    const picked = await pickFile(t("cvs.file.unnamed")).catch(() => "unread" as const);
    openedRef.current = false;
    setPicking(false);
    onClosed();
    if (picked !== "closed") await open.give(picked, mark);
  };
  return { picking, pick };
}

interface OwnFileProps {
  readonly cv: PhoneCv;
  readonly now: CvNow;
  /** Nothing can be pressed: the CV is old, or another press is under way. */
  readonly off: boolean;
}

interface BeforeProps {
  /** The file on its way to another CV. */
  readonly other: string | undefined;
  readonly first: boolean;
}

/** What the person reads before they press: that another file goes now, or what the first one does. */
function Before({ other, first }: BeforeProps) {
  const { t } = useTranslation();
  if (other !== undefined)
    return (
      <Said size="small" tone="inkMuted">
        {t("cvs.file.other", { file: isolated(other) })}
      </Said>
    );
  if (!first) return null;
  return (
    <Words size="small" tone="inkMuted">
      {t("cvs.file.asIs")}
    </Words>
  );
}

/** The way to give the CV a file from this phone. It asks first when that takes another's place. */
export function OwnFile({ cv, now, off: otherwiseOff }: OwnFileProps) {
  const { file, mark, id } = cv;
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  /** The CV whose file the person said yes to replace. */
  const [agreed, setAgreed] = useState<string>();
  const { picking, pick } = usePick(now, mark, () => setAsking(false));
  const way = useFileOnItsWay();
  const other = way?.cv === id ? undefined : way?.name;
  const card = fileCard(now, link.carries("addCvOwnFile"));
  if (card === "sending" && now.file !== undefined)
    return <Sending sent={now.file} onStop={now.open.stopFile} />;
  if (card === "tooOld")
    return (
      <Words size="small" tone="inkMuted">
        {t("cvs.file.tooOld")}
      </Words>
    );
  const off = otherwiseOff || picking || other !== undefined;
  const why = whyNoFile(t, now.told);
  // After a file that was not added they pick again, with no second yes while the CV is the same.
  const asks = file !== undefined && (why === undefined || agreed !== mark);
  const first = file === undefined ? t("cvs.file.add") : t("cvs.file.replace");
  return (
    <View style={{ gap: SPACE.m }}>
      {why === undefined ? null : <WhyNot text={why} told={now.told} />}
      <Before other={other} first={file === undefined && why === undefined} />
      <Button
        label={why === undefined ? first : t("cvs.file.choose")}
        disabled={off}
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
          off={off}
          onYes={() => {
            setAgreed(mark);
            void pick();
          }}
          onNo={() => setAsking(false)}
        />
      ) : null}
    </View>
  );
}
