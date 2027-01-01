import type { PhoneCv } from "@applycalm/core/phone-link/cvs";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import Monitor from "lucide-react-native/icons/monitor";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Image, Pressable, View } from "react-native";
import { CvPages } from "@applycalm/core/phone-side/cv-pages";
import type { OpenCv } from "../../jobs/open-cv.ts";
import { Button } from "../../parts/Button.tsx";
import { Card } from "../../parts/Card.tsx";
import { LinkRow } from "../../parts/LinkRow.tsx";
import { Marked } from "../../parts/Marked.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { Words } from "../../parts/Words.tsx";
import { link } from "../../phone.ts";
import type { Screens } from "../../screens.ts";
import { PRESSED, SPACE } from "../../theme/tokens.ts";
import { useOffline, usePages } from "../../use.ts";

/** The width of an A4 page over its height, until the page says its own. */
const SHEET = 210 / 297;

/** A line in the page's place, for a page that does not come. */
function Instead({ text }: { readonly text: string }) {
  return (
    <View style={{ padding: SPACE.l }}>
      <Marked icon={Monitor} tone="inkMuted" size="body" text={text} />
    </View>
  );
}

interface FirstPageProps {
  readonly cv: PhoneCv;
  readonly open: OpenCv;
  /** The CV is from a connection that is over, so no page can be asked for. */
  readonly old: boolean;
}

interface PictureProps extends FirstPageProps {
  readonly pages: CvPages;
  readonly onOpen: () => void;
}

/** The first page as wide as its card, which opens all of them. */
function Picture({ pages, cv: { mark }, open, old, onOpen }: PictureProps) {
  const { t } = useTranslation();
  const { shown, ready } = usePages(pages);
  useEffect(() => {
    if (ready) pages.want([1]);
  }, [pages, ready]);
  // The computer drew another CV than the one on show, or has it no more, so the phone reads it again.
  const other = shown.none === "gone" || (shown.mark !== undefined && shown.mark !== mark);
  useEffect(() => {
    if (other) open.look();
  }, [other, open]);
  const offline = useOffline();
  const page = shown.pictures.get(1);
  const [sheet, setSheet] = useState(SHEET);
  const drawn = page === undefined ? sheet : page.width / page.height;
  if (drawn !== sheet) setSheet(drawn);
  if (shown.failed.has(1))
    return (
      <View style={{ gap: SPACE.m, padding: SPACE.l }}>
        <Words centred>{t("job.pages.failed")}</Words>
        <Button label={t("action.again")} onPress={() => pages.again(1)} />
      </View>
    );
  if (shown.none === "noPicture") return <Instead text={t("job.pages.noneHelp")} />;
  // A page that is away for a while keeps its room, or what the person was at further down would move
  // out of sight, as when Android puts the app away for its box of files.
  const shape = { aspectRatio: sheet };
  if (page === undefined && offline)
    return (
      <View style={{ ...shape, justifyContent: "center" }}>
        <Instead text={t("cvs.pageLater")} />
      </View>
    );
  if (page === undefined)
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t("job.pages.loading", { number: 1 })}
        style={{ ...shape, justifyContent: "center" }}
      >
        <Spinner />
      </View>
    );
  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={t("pdf.page", { at: 1, of: page.pages })}
      accessibilityHint={t("job.pages.see")}
      disabled={old}
      onPress={onOpen}
      style={({ pressed }) => ({ ...shape, opacity: pressed ? PRESSED : 1 })}
    >
      <Image
        source={{ uri: `data:image/jpeg;base64,${page.jpeg}` }}
        resizeMode="contain"
        fadeDuration={0}
        style={{ width: "100%", height: "100%" }}
      />
    </Pressable>
  );
}

/** The first page of the file employers get, and the way to all of them. The computer has no picture
 * of a Word file. */
export function FirstPage({ cv, open, old }: FirstPageProps) {
  const { id, file } = cv;
  const { t } = useTranslation();
  const own = file?.goes === true;
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const [pages] = useState(() => new CvPages(link.ask, { id, own }));
  const opens = () => navigation.navigate("cvFile", { id, own });
  if (own && (file.kind === "docx" || file.unread === true))
    return (
      <Card>
        <Instead text={file.unread === true ? t("cvs.fileUnread") : t("cvs.wordFile")} />
      </Card>
    );
  return (
    <Card inset={0}>
      <Picture {...{ pages, cv, open, old }} onOpen={opens} />
      <LinkRow label={t("job.pages.see")} disabled={old} onPress={opens} />
    </Card>
  );
}
