import { CameraView, useCameraPermissions } from "expo-camera";
import ScanQrCode from "lucide-react-native/icons/scan-qr-code";
import { useIsFocused } from "@react-navigation/native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Linking, View } from "react-native";
import { Button } from "../parts/Button.tsx";
import { Said } from "../parts/Said.tsx";
import { CAMERA_HEIGHT, CORNER, SPACE } from "../theme/tokens.ts";

type Camera = "closed" | "open" | "off" | "failed";

/** The button that opens the camera in a card, which hands on each QR code it sees. */
export function Scanner({ onCode }: { readonly onCode: (text: string) => void }) {
  const { t } = useTranslation();
  const [camera, setCamera] = useState<Camera>("closed");
  const [, ask, look] = useCameraPermissions();
  // Settings opens over this screen, and the camera would go on behind it.
  const inView = useIsFocused();
  const open = async () => setCamera((await ask()).granted ? "open" : "off");
  useEffect(() => {
    // The person may have allowed the camera in the phone's settings since.
    const again = async () => {
      if ((await look()).granted) setCamera((now) => (now === "off" ? "closed" : now));
    };
    const watching = AppState.addEventListener("change", (state) => {
      if (state === "active") void again();
    });
    return () => watching.remove();
  }, [look]);
  if (camera === "open" && inView)
    return (
      <View style={{ height: CAMERA_HEIGHT, overflow: "hidden", borderRadius: CORNER.sheet }}>
        <CameraView
          accessible
          accessibilityLabel={t("connect.camera")}
          style={{ flex: 1 }}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={({ data }) => onCode(data)}
          onMountError={() => setCamera("failed")}
        />
      </View>
    );
  const problem = {
    closed: undefined,
    open: undefined,
    off: t("connect.cameraOff"),
    failed: t("connect.cameraFailed"),
  };
  return (
    <View style={{ gap: SPACE.m }}>
      {problem[camera] === undefined ? null : <Said>{problem[camera]}</Said>}
      <Button kind="main" icon={ScanQrCode} label={t("connect.scan")} onPress={() => void open()} />
      {camera === "off" ? (
        <Button label={t("action.phoneSettings")} onPress={() => void Linking.openSettings()} />
      ) : null}
    </View>
  );
}
