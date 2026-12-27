import type { PhoneCv } from "@applycalm/core/phone-link/cvs";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import type { OpenCv } from "../../jobs/open-cv.ts";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Option } from "../../parts/Option.tsx";
import { Words } from "../../parts/Words.tsx";
import type { Screens } from "../../screens.ts";
import { SPACE } from "../../theme/tokens.ts";

interface SentFileProps {
  readonly cv: PhoneCv;
  readonly open: OpenCv;
  /** Nothing can be pressed: the CV is old, or another press is under way. */
  readonly off: boolean;
}

/** Which file employers get of this CV. A choice counts at once, and can be made again. */
export function SentFile({ cv: { id, file }, open, off }: SentFileProps) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  if (file === undefined)
    return (
      <Card title={t("cvs.sent")} note={t("cvs.noOwn")}>
        <View style={{ padding: SPACE.l }}>
          <Words weight="strong">{t("sentFile.made")}</Words>
          <Words size="small" tone="inkMuted">
            {t("job.cv.madeUnchanged")}
          </Words>
        </View>
      </Card>
    );
  // The other file, beside the one whose first page stands over this card.
  const other = !file.goes;
  const choose = (own: boolean) => own !== file.goes && void open.send(own);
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
            label={t("sentFile.made")}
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
      </View>
    </Card>
  );
}
