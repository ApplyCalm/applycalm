// An iPhone's notifications. Their package is loaded once the person turns them on, and Android's
// part of it is left out of the app.
import type { NotificationResponse } from "expo-notifications";
import { Platform } from "react-native";
import type { Tap } from "@applycalm/core/phone-link/app-address";
import type { System } from "../notices/notices.ts";
import { tapOn } from "../notices/tap.ts";

const loaded = () => import("expo-notifications");
/** The last one that asked to hear the taps, as the one before it can end only after it began. */
let following: Follows | undefined;

export interface Follows {
  readonly opens: (tap: Tap) => void;
  /** Whether the phone shows one that arrives while the app is in front. */
  readonly shows: (tap: Tap) => boolean;
}

interface Notifications extends System {
  /** Hears the taps, also the one that started the app, until the function it gives is called. */
  readonly follows: (says: Follows) => Promise<() => void>;
}

const notifications: Notifications = {
  allows: async () => {
    const { getPermissionsAsync, requestPermissionsAsync } = await loaded();
    const { granted, canAskAgain } = await getPermissionsAsync();
    if (granted || !canAskAgain) return granted;
    const asked = await requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } });
    return asked.granted;
  },
  address: async () => {
    const { data } = await (await loaded()).getDevicePushTokenAsync();
    return String(data);
  },
  clears: async () => (await loaded()).dismissAllNotificationsAsync(),
  follows: async (says) => {
    const { opens, shows } = says;
    following = says;
    const ours = await loaded();
    ours.setNotificationHandler({
      handleNotification: async ({ request }) => {
        const shown = shows(tapOn(request.content.data));
        return {
          shouldShowBanner: shown,
          shouldShowList: shown,
          shouldPlaySound: false,
          shouldSetBadge: false,
        };
      },
    });
    const tapped = ({ notification }: NotificationResponse) => {
      ours.clearLastNotificationResponse();
      opens(tapOn(notification.request.content.data));
    };
    const started = ours.getLastNotificationResponse();
    if (started) tapped(started);
    const watching = ours.addNotificationResponseReceivedListener(tapped);
    return () => {
      watching.remove();
      if (following === says) ours.setNotificationHandler(null);
    };
  },
};

export const iPhoneNotifications = Platform.OS === "ios" ? notifications : undefined;
