import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import { splitAddress } from "../../live/address.ts";
import type { LiveTab } from "../../live/tabs.ts";
import { Button } from "../../parts/Button.tsx";
import { Rows } from "../../parts/Rows.tsx";
import { Sheet } from "../../parts/Sheet.tsx";
import { Words } from "../../parts/Words.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { Choice } from "../Choice.tsx";

interface TabsSheetProps {
  readonly tabs: readonly LiveTab[];
  readonly shown: number | undefined;
  readonly onChoose: (tab: number) => void;
  readonly onClose: () => void;
}

/** The tabs this application has open on the computer, each by its title and its site. */
export function TabsSheet({ tabs, shown, onChoose, onClose }: TabsSheetProps) {
  const { t } = useTranslation();
  return (
    <Sheet onClose={onClose}>
      <View style={{ padding: SPACE.l }}>
        <Words size="heading" weight="medium" heading>
          {t("browser.tabs")}
        </Words>
      </View>
      <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        <View accessibilityRole="radiogroup">
          <Rows>
            {tabs.map(({ id, title, address }) => {
              const { site } = splitAddress(address);
              return (
                <Choice
                  key={id}
                  label={title === "" ? site : title}
                  note={title === "" ? undefined : site}
                  chosen={id === shown}
                  onChoose={() => {
                    onChoose(id);
                    onClose();
                  }}
                />
              );
            })}
          </Rows>
        </View>
      </ScrollView>
      <View style={{ padding: SPACE.l }}>
        <Button label={t("action.cancel")} onPress={onClose} />
      </View>
    </Sheet>
  );
}
