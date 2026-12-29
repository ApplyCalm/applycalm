import type { PhoneCv } from "@applycalm/core/phone-link/cvs";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Option } from "../../parts/Option.tsx";
import { Words } from "../../parts/Words.tsx";
import { link } from "../../phone.ts";
import type { Screens } from "../../screens.ts";
import { SPACE } from "../../theme/tokens.ts";
import type { CvNow } from "../../use.ts";
import { OwnFile } from "./OwnFile.tsx";

interface SentFileProps {
  readonly cv: PhoneCv;
  readonly now: CvNow;
  /** Nothing can be pressed: the CV is old, or another press is under way. */
  readonly off: boolean;
}

/** The CV has no file of the person's, with the way to add one. */
function MadeAlone(props: SentFileProps) {
  const { t } = useTranslation();
  // The card says itself that the computer is too old for a file from here.
  const note = link.carries("addCvOwnFile") ? { note: t("cvs.noOwn") } : {};
  return (
    <Card title={t("cvs.sent")} {...note}>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <View>
          <Words weight="strong">{t("sentFile.either")}</Words>
          <Words size="small" tone="inkMuted">
            {t("job.cv.madeUnchanged")}
          </Words>
        </View>
        <OwnFile {...props} />
      </View>
    </Card>
  );
}

/** Which file employers get of this CV. A choice counts at once, and can be made again. */
export function SentFile({ cv, now, off }: SentFileProps) {
  const { id, file } = cv;
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  if (file === undefined) return <MadeAlone {...{ cv, now, off }} />;
  // The other file, beside the one whose first page stands over this card.
  const other = !file.goes;
  const choose = (own: boolean) => own !== file.goes && void now.open.send(own);
  return (
    <Card title={t("cvs.sent")} note={t("cvs.sentHint")}>
      <View style={{ gap: SPACE.l, padding: SPACE.l }}>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t("cvs.sent")}
          style={{ gap: SPACE.s }}
        >
          <Option
            label={t("sentFile.own")}
            note={file.name}
            chosen={file.goes}
            disabled={off || file.unread === true}
            onChoose={() => choose(true)}
          />
          <Option
            label={t("sentFile.either")}
            note={t("job.cv.madeUnchanged")}
            chosen={!file.goes}
            disabled={off}
            onChoose={() => choose(false)}
          />
        </View>
        {file.unread === true ? (
          <Marked icon={TriangleAlert} tone="attention" text={t("cvs.fileUnread")} />
        ) : null}
        {file.hasText ? null : (
          <Marked icon={TriangleAlert} tone="attention" text={t("sentFile.noText")} />
        )}
        {other && (file.kind === "docx" || file.unread === true) ? null : (
          <Button
            disabled={off}
            label={other ? t("cvs.seeOwn") : t("cvs.seeMade")}
            onPress={() => navigation.navigate("cvFile", { id, own: other })}
          />
        )}
        <OwnFile {...{ cv, now, off }} />
      </View>
    </Card>
  );
}
