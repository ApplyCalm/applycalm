import RotateCw from "lucide-react-native/icons/rotate-cw";
import Layers from "lucide-react-native/icons/layers";
import ZoomIn from "lucide-react-native/icons/zoom-in";
import ZoomOut from "lucide-react-native/icons/zoom-out";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { splitAddress } from "@applycalm/core/phone-side/live/address";
import { WHOLE } from "@applycalm/core/phone-side/live/lie";
import type { LivePage } from "@applycalm/core/phone-side/live/live-page";
import type { PageShown } from "@applycalm/core/phone-side/live/page-shown";
import { IconButton } from "../../parts/IconButton.tsx";
import { Spinner } from "../../parts/Spinner.tsx";
import { Words } from "../../parts/Words.tsx";
import { useColours } from "../../theme/look.tsx";
import { HAIRLINE, MOST, SPACE, TOUCH } from "../../theme/tokens.ts";

interface AddressBarProps {
  readonly page: LivePage;
  readonly shown: PageShown;
  /** Whether the computer hears the phone, and no button's answer is still to come. */
  readonly ready: boolean;
  /** Whether the connection is gone for longer than a moment. */
  readonly closed: boolean;
  /** Whether ApplyCalm holds a form of the page, which then stands still and never ends loading. */
  readonly held: boolean;
  /** Opens the choice of its tabs. */
  readonly onTabs: () => void;
}

/** Where the page is, with its site in full, the tabs when there are several, and Reload. */
export function AddressBar({ page, shown, ready, closed, held, onTabs }: AddressBarProps) {
  const { t } = useTranslation();
  const colours = useColours();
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
        backgroundColor: colours.sunken,
      }}
    >
      <View
        accessible
        accessibilityLabel={`${t("browser.address")}: ${tab?.address ?? ""}`}
        style={{ flexGrow: 1, flexShrink: 1, flexDirection: "row", paddingVertical: SPACE.s }}
      >
        {/* One line, read from left to right. The path alone gives way. A site wider than the bar takes
            more lines, so no part of it is cut. */}
        <View style={{ flexShrink: 1, flexDirection: "row", direction: "ltr" }}>
          <View style={{ flexShrink: 0, maxWidth: "100%" }}>
            <Words size="small" weight="strong" address maxFontSizeMultiplier={MOST.bar}>
              {site}
            </Words>
          </View>
          {rest === "" ? null : (
            <View style={{ flexShrink: 1 }}>
              <Words
                size="small"
                tone="inkMuted"
                address
                numberOfLines={1}
                maxFontSizeMultiplier={MOST.bar}
              >
                {rest}
              </Words>
            </View>
          )}
        </View>
      </View>
      {tabs.length > 1 && !closed ? (
        <IconButton icon={Layers} label={t("browser.tabs")} onPress={onTabs} />
      ) : null}
      <Zoom page={page} off={shown.drawn === undefined} />
      {closed ? null : <Reload {...{ page, bar, ready, held }} yours={shown.yours} />}
    </View>
  );
}

/** Twice the size and back, for a person who cannot spread two fingers. */
function Zoom({ page, off }: { readonly page: LivePage; readonly off: boolean }) {
  const { t } = useTranslation();
  const { fingers } = page;
  const { zoom } = useSyncExternalStore(fingers.listen, fingers.lie, () => WHOLE);
  return (
    <IconButton
      icon={zoom > 1 ? ZoomOut : ZoomIn}
      label={zoom > 1 ? t("pdf.zoomOut") : t("pdf.zoomIn")}
      disabled={off}
      onPress={() => fingers.zooms()}
    />
  );
}

/** Reload for whoever has control, or a spinner in its place while the page loads. It is off while a
 * form waits. */
function Reload({
  page,
  bar,
  ready,
  held,
  yours,
}: Pick<AddressBarProps, "page" | "ready" | "held"> & Pick<PageShown, "bar" | "yours">) {
  const { t } = useTranslation();
  if (bar?.loading === true && !held)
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
  if (!yours) return null;
  return (
    <IconButton
      icon={RotateCw}
      label={t("browser.reload")}
      disabled={!ready || held || bar === undefined}
      onPress={() => void page.reload()}
    />
  );
}
