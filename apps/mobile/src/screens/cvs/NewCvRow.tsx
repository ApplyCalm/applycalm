import type { NeedsYou } from "@applycalm/core/phone-link/messages";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import FilePlus from "lucide-react-native/icons/file-plus";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { isolated } from "../../isolated.ts";
import { Card } from "../../parts/Card.tsx";
import { AFTER_SQUARE, LinkRow, Square } from "../../parts/LinkRow.tsx";
import type { Screens } from "../../screens.ts";
import { useLink } from "../../use.ts";

type Told = NonNullable<NeedsYou["cvImport"]>;

/** How far the file of a phone is that the computer has, or nothing while it has none. */
function standsWords(t: TFunction, told: Told | undefined): string | undefined {
  if (told?.file === undefined) return undefined;
  const file = { file: isolated(told.file) };
  if (told.kind === "reading") return t("newCv.now.reading", file);
  return told.kind === "review" ? t("newCv.now.review", file) : t("newCv.now.file", file);
}

/** The way to a new CV from a file on this phone, and how far the one under way is. */
export function NewCvRow() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const view = useLink();
  const told = view.state === "paired" ? view.cvImport : undefined;
  return (
    <Card inset={AFTER_SQUARE}>
      <LinkRow
        strong
        mark={<Square icon={FilePlus} colour="pink" />}
        label={t("newCv.open")}
        note={standsWords(t, told)}
        onPress={() => navigation.navigate("newCv")}
      />
    </Card>
  );
}
