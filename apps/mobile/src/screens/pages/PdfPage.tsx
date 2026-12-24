import type { PagePicture } from "@applycalm/core/phone-link/job";
import RotateCw from "lucide-react-native/icons/rotate-cw";
import { useTranslation } from "react-i18next";
import { Image, View } from "react-native";
import { Button } from "../../parts/Button.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { Words } from "../../parts/Words.tsx";
import { useColours } from "../../theme/look.tsx";
import { HAIRLINE, SPACE } from "../../theme/tokens.ts";
import type { Placed } from "./zoom.ts";

interface PageProps {
  readonly place: Placed;
  readonly count: number;
  readonly picture: PagePicture | undefined;
  /** Whether the page is in view or next to it. Another one is not drawn, as a page is large. */
  readonly near: boolean;
  readonly failed: boolean;
  readonly onAgain: () => void;
}

/** What stands in the page's place until it is here. */
function Waiting({ place: { number }, failed, onAgain }: PageProps) {
  const { t } = useTranslation();
  if (failed)
    return (
      <View style={{ gap: SPACE.m, padding: SPACE.l }}>
        <Words centred>{t("job.pages.failed")}</Words>
        <Button icon={RotateCw} label={t("action.again")} onPress={onAgain} />
      </View>
    );
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t("job.pages.loading", { number })}
    >
      <Spinner />
    </View>
  );
}

/** One page of the PDF, as the computer drew it. A screen reader hears its words. */
export function PdfPage(props: PageProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const { place, count, picture, near } = props;
  const at = { at: place.number, of: count };
  return (
    <View
      style={{
        position: "absolute",
        top: place.top,
        width: place.width,
        height: place.height,
        alignSelf: "center",
        justifyContent: "center",
        borderWidth: HAIRLINE,
        borderColor: colours.line,
        backgroundColor: colours.raised,
      }}
    >
      {picture === undefined ? (
        <Waiting {...props} />
      ) : near ? (
        <Image
          accessible
          accessibilityRole="image"
          accessibilityLabel={
            picture.text === ""
              ? t("job.pages.silent", at)
              : `${t("pdf.page", at)}. ${picture.text}`
          }
          source={{ uri: `data:image/jpeg;base64,${picture.jpeg}` }}
          resizeMode="contain"
          fadeDuration={0}
          style={{ width: "100%", height: "100%" }}
        />
      ) : null}
    </View>
  );
}
