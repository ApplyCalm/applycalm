import RotateCw from "lucide-react-native/icons/rotate-cw";
import Layers from "lucide-react-native/icons/layers";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { splitAddress } from "../../live/address.ts";
import type { LivePage, PageShown } from "../../live/live-page.ts";
import { IconButton } from "../../parts/IconButton.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { Words } from "../../parts/Words.tsx";
import { useColours } from "../../theme/look.tsx";
import { HAIRLINE, MOST, SPACE, TOUCH } from "../../theme/tokens.ts";
import { TabsSheet } from "./TabsSheet.tsx";

interface AddressBarProps {
  readonly page: LivePage;
  readonly shown: PageShown;
  /** Whether the person can move the page now. */
  readonly drives: boolean;
}

/** Where the page is, with its site in full, the tabs when there are several, and Reload. */
export function AddressBar({ page, shown, drives }: AddressBarProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const [choosing, setChoosing] = useState(false);
  const { tabs = [], tab, bar } = shown;
  const { site, rest } = splitAddress(tab?.address ?? "");
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        minHeight: TOUCH,
        paddingStart: SPACE.l,
        paddingEnd: SPACE.s,
        borderBottomWidth: HAIRLINE,
        borderBottomColor: colours.line,
        backgroundColor: colours.surface,
      }}
    >
      <View
        accessible
        accessibilityLabel={`${t("browser.address")}: ${tab?.address ?? ""}`}
        style={{ flexGrow: 1, flexShrink: 1 }}
      >
        <Words size="small" weight="medium" address maxFontSizeMultiplier={MOST.bar}>
          {site}
        </Words>
        {rest === "" ? null : (
          <Words
            size="small"
            tone="inkMuted"
            address
            numberOfLines={1}
            maxFontSizeMultiplier={MOST.bar}
          >
            {rest}
          </Words>
        )}
      </View>
      {tabs.length > 1 ? (
        <IconButton icon={Layers} label={t("browser.tabs")} onPress={() => setChoosing(true)} />
      ) : null}
      <Reload page={page} bar={bar} drives={drives} />
      {choosing ? (
        <TabsSheet
          tabs={tabs}
          shown={tab?.id}
          onChoose={(id) => page.choose(id)}
          onClose={() => setChoosing(false)}
        />
      ) : null}
    </View>
  );
}

/** Reload, or a spinner in its place while the page loads. */
function Reload({
  page,
  bar,
  drives,
}: Pick<AddressBarProps, "page" | "drives"> & Pick<PageShown, "bar">) {
  const { t } = useTranslation();
  if (bar?.loading === true)
    return (
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t("live.loading")}
        style={{ width: TOUCH, height: TOUCH, justifyContent: "center" }}
      >
        <Spinner />
      </View>
    );
  return (
    <IconButton
      icon={RotateCw}
      label={t("browser.reload")}
      disabled={!drives || bar === undefined}
      onPress={() => void page.reload()}
    />
  );
}
