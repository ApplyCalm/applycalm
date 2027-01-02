import type { PhoneCv } from "@applycalm/core/phone-link/cvs";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { isolated } from "../../isolated.ts";
import { pickFile } from "../../native/pick-file.ts";
import { Button } from "../../parts/Button.tsx";
import { Question } from "../../parts/Question.tsx";
import { Said } from "../../parts/Said.tsx";
import { Words } from "../../parts/Words.tsx";
import { link } from "../../phone.ts";
import { SPACE } from "../../theme/tokens.ts";
import { type CvNow, useFileOnItsWay } from "../../use.ts";
import { fileCard, MOST_MB, whyNoFile } from "./file-words.ts";
import { Sending, WhyNot } from "./FileParts.tsx";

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
      {why === undefined ? null : <WhyNot text={why} stopped={now.told === "fileStopped"} />}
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
