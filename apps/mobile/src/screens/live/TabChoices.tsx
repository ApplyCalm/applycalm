import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import { splitAddress } from "@applycalm/core/phone-side/live/address";
import type { LiveTab } from "@applycalm/core/phone-side/live/tabs";
import { Rows } from "../../parts/Rows.tsx";
import { SheetTitle } from "../../parts/SheetTitle.tsx";
import { useBeside } from "../../theme/look.tsx";
import { SPACE } from "../../theme/tokens.ts";
import { Choice } from "../Choice.tsx";
import { SheetCancel, SheetHead } from "./sheet-ends.tsx";

interface TabChoicesProps {
  readonly tabs: readonly LiveTab[];
  readonly shown: number | undefined;
  readonly onChoose: (tab: number) => void;
  readonly onClose: () => void;
}

/** The tabs this application has open on the computer, each by its title and its site. */
export function TabChoices({ tabs, shown, onChoose, onClose }: TabChoicesProps) {
  const { t } = useTranslation();
  // Huge text leaves no room over the rows for a fixed title and Cancel, so they scroll with them.
  const roomy = useBeside() === "row";
  const title = (
    <SheetHead>
      <SheetTitle>{t("browser.tabs")}</SheetTitle>
    </SheetHead>
  );
  const cancel = <SheetCancel onClose={onClose} />;
  return (
    <>
      {roomy ? title : null}
      <ScrollView alwaysBounceVertical={false} style={{ flexGrow: 0, flexShrink: 1 }}>
        {roomy ? null : title}
        <View accessibilityRole="radiogroup">
          <Rows>
            {tabs.map(({ id, title: name, address }) => {
              const { site } = splitAddress(address);
              return (
                <Choice
                  key={id}
                  label={name === "" ? site : name}
                  note={name === "" ? undefined : site}
                  chosen={id === shown}
                  inset={SPACE.xl}
                  onChoose={() => {
                    onChoose(id);
                    onClose();
                  }}
                />
              );
            })}
          </Rows>
        </View>
        {roomy ? null : cancel}
      </ScrollView>
      {roomy ? cancel : null}
    </>
  );
}
