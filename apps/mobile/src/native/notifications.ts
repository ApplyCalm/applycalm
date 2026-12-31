// The phone's notifications. Their package is loaded once the person turns them on.
import { CHANNEL } from "@applycalm/server-contract/channel";
import type { NotificationResponse } from "expo-notifications";
import { Platform } from "react-native";
import type { Tap } from "@applycalm/core/phone-link/app-address";
import type { System } from "../notices/notices.ts";
import { tapOn } from "../notices/tap.ts";
import { safeBox } from "./safe-box.ts";

const loaded = () => import("expo-notifications");
/** The last one that asked to hear the taps, as the one before it can end only after it began. */
let following: Follows | undefined;
/** The last tap that opened something. Android starts an app it ended with the tap that opened it
 * before, also where the person comes back to it another way. */
const lastTap = safeBox("tap");
/** The date tells it from an older notification whose place it took. */
const nameOf = ({ notification: { date, request } }: NotificationResponse): string =>
  `${request.identifier} ${date}`;

export interface Follows {
  readonly opens: (tap: Tap) => void;
  /** Whether the phone shows one that arrives while the app is in front. */
  readonly shows: (tap: Tap) => boolean;
}

/** Why Google's part of the phone gave the app no address. The rest are faults of the build. */
const NO_GOOGLE = /MISSING_INSTANCEID_SERVICE/u;
const NOT_NOW = /SERVICE_NOT_AVAILABLE|INTERNAL_SERVER_ERROR|InternalServerError/u;

/** Gives Android the name of the app's notifications, which has to come before the question, and
 * says whether the person left them on under it. */
async function named(name: string): Promise<boolean> {
  const { AndroidImportance, getNotificationChannelAsync, setNotificationChannelAsync } =
    await loaded();
  await setNotificationChannelAsync(CHANNEL, { name, importance: AndroidImportance.HIGH });
  return (await getNotificationChannelAsync(CHANNEL))?.importance !== AndroidImportance.NONE;
}

interface Notifications extends System {
  /** Hears the taps, also the one that started the app, until the function it gives is called. */
  readonly follows: (says: Follows) => Promise<() => void>;
}

export const phoneNotifications: Notifications = {
  allows: async ({ name, now }) => {
    const { getPermissionsAsync, requestPermissionsAsync } = await loaded();
    const android = Platform.OS === "android";
    const on = !android || (await named(name));
    const { granted, canAskAgain } = await getPermissionsAsync();
    // An iPhone asks once. Android would ask again right after a no, so only the switch asks there.
    if (granted || !canAskAgain || (android && !now)) return granted && on;
    const asked = await requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } });
    return asked.granted && on;
  },
  address: async () => {
    const { getDevicePushTokenAsync } = await loaded();
    try {
      return { at: String((await getDevicePushTokenAsync()).data) };
    } catch (error) {
      const why = String(error);
      if (NO_GOOGLE.test(why)) return "noGoogle";
      if (NOT_NOW.test(why)) return "systemAway";
      throw error;
    }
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
    const tapped = (response: NotificationResponse) => {
      ours.clearLastNotificationResponse();
      opens(tapOn(response.notification.request.content.data));
      if (Platform.OS === "android") void lastTap.write(nameOf(response));
    };
    const started = ours.getLastNotificationResponse();
    const old = Platform.OS === "android" && started && nameOf(started) === (await lastTap.read());
    if (started && !old) tapped(started);
    const watching = ours.addNotificationResponseReceivedListener(tapped);
    return () => {
      watching.remove();
      if (following === says) ours.setNotificationHandler(null);
    };
  },
};
