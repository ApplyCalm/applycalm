import ZoomIn from "lucide-react-native/icons/zoom-in";
import ZoomOut from "lucide-react-native/icons/zoom-out";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconButton } from "../../parts/IconButton.tsx";
import { Words } from "../../parts/Words.tsx";
import { useColours } from "../../theme/look.tsx";
import { HAIRLINE, SPACE } from "../../theme/tokens.ts";
import { stepped } from "./zoom.ts";

interface BarProps {
  readonly at: number;
  readonly count: number;
  readonly zoom: number;
  readonly onZoom: (zoom: number) => void;
}

/** Which page the person reads, between the two ways to change its size. */
export function ZoomBar({ at, count, zoom, onZoom }: BarProps) {
  const { t } = useTranslation();
  const colours = useColours();
  const { bottom } = useSafeAreaInsets();
  const closer = stepped(zoom, "in");
  const wider = stepped(zoom, "out");
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: SPACE.s,
        paddingBottom: bottom,
        borderTopWidth: HAIRLINE,
        borderTopColor: colours.line,
        backgroundColor: colours.surface,
      }}
    >
      <IconButton
        icon={ZoomOut}
        label={t("pdf.zoomOut")}
        disabled={wider === undefined}
        onPress={() => wider !== undefined && onZoom(wider)}
      />
      <Words size="small" centred>
        {t("pdf.page", { at, of: count })}
      </Words>
      <IconButton
        icon={ZoomIn}
        label={t("pdf.zoomIn")}
        disabled={closer === undefined}
        onPress={() => closer !== undefined && onZoom(closer)}
      />
    </View>
  );
}
