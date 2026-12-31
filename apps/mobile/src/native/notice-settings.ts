import { Linking, Platform } from "react-native";
import { ID } from "../app-id.ts";

const PAGE = "android.settings.APP_NOTIFICATION_SETTINGS";
const APP = [{ key: "android.provider.extra.APP_PACKAGE", value: ID }];

/** Opens what the phone's settings say of the app's notifications, or of the app as a whole where
 * they have no such page. */
export const openNoticeSettings = (): Promise<void> =>
  Platform.OS === "android"
    ? Linking.sendIntent(PAGE, APP).catch(() => Linking.openSettings())
    : Linking.openSettings();
