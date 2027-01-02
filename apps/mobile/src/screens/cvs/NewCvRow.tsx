import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import FilePlus from "lucide-react-native/icons/file-plus";
import { useTranslation } from "react-i18next";
import { Card } from "../../parts/Card.tsx";
import { AFTER_SQUARE, LinkRow, Square } from "../../parts/LinkRow.tsx";
import type { Screens } from "../../screens.ts";
import { useLink } from "../../use.ts";
import { importRow } from "./import-row.ts";

/** The way to a new CV from a file on this phone, and how far the one under way is. */
export function NewCvRow() {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<Screens>>();
  const view = useLink();
  const { label, note } = importRow(t, view.state === "paired" ? view.cvImport : undefined);
  return (
    <Card inset={AFTER_SQUARE}>
      <LinkRow
        strong
        mark={<Square icon={FilePlus} colour="pink" />}
        label={label}
        note={note}
        onPress={() => navigation.navigate("newCv")}
      />
    </Card>
  );
}
