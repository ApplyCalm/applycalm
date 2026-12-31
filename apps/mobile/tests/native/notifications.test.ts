// What Android's own part of the notifications is asked, and what the app makes of its answers. Bun
// cannot read React Native's own files, so the test plays the parts of them that this file uses.
import { deepEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { mock } from "bun:test";
import { CHANNEL } from "@applycalm/server-contract/channel";

interface Android {
  /** What was asked of the phone, in turn. */
  readonly heard: string[];
  granted: boolean;
  canAskAgain: boolean;
  /** How loud the person left the app's notifications. */
  importance: number;
  fault: Error | undefined;
  /** The tap that started the app. */
  started: Response | undefined;
  /** Whether Android has the page that this intent names. */
  page: boolean;
  readonly taps: Set<(response: Response) => void>;
}
const android: Android = {
  heard: [],
  granted: false,
  canAskAgain: true,
  importance: 6,
  fault: undefined,
  started: undefined,
  page: true,
  taps: new Set(),
};
interface Response {
  readonly notification: { readonly request: { readonly content: { readonly data: unknown } } };
}
const NAMED = "Applications that need you";

await mock.module("react-native", () => ({
  Platform: { OS: "android" },
  Linking: {
    sendIntent: async (action: string, extras: { key: string; value: string }[]) => {
      android.heard.push(`${action} ${extras.map(({ key, value }) => `${key}=${value}`).join()}`);
      if (!android.page) throw new Error("Could not launch Intent");
    },
    openSettings: async () => void android.heard.push("the app's own page"),
  },
}));
await mock.module("expo-notifications", () => ({
  AndroidImportance: { NONE: 2, HIGH: 6 },
  setNotificationChannelAsync: async (id: string, { name, importance }: Channel) => {
    android.heard.push(`channel ${id} ${name} ${importance}`);
  },
  getNotificationChannelAsync: async () => ({ importance: android.importance }),
  getPermissionsAsync: async () => ({ granted: android.granted, canAskAgain: android.canAskAgain }),
  requestPermissionsAsync: async () => {
    android.heard.push("asks");
    android.granted = true;
    return { granted: true };
  },
  getDevicePushTokenAsync: async () => {
    if (android.fault) throw android.fault;
    return { type: "android", data: "google-token" };
  },
  setNotificationHandler: () => undefined,
  getLastNotificationResponse: () => android.started ?? null,
  clearLastNotificationResponse: () => undefined,
  addNotificationResponseReceivedListener: (tapped: (response: Response) => void) => {
    android.taps.add(tapped);
    return { remove: () => android.taps.delete(tapped) };
  },
}));

interface Channel {
  readonly name: string;
  readonly importance: number;
}

/** How Android says that Google's part of it gave no address. */
const failed = (why: string) =>
  new Error(
    `Fetching the token failed: java.util.concurrent.ExecutionException: java.io.IOException: ${why}`,
  );

const { phoneNotifications: system } = await import("../../src/native/notifications.ts");
const { openNoticeSettings } = await import("../../src/native/notice-settings.ts");

/** The person tapped a notification of `application`. */
const tap = (application: string): Response => ({
  notification: { request: { content: { data: { application } } } },
});

void test("Android asks the person only as they turned the switch, under the app's own name", async () => {
  const channel = `channel ${CHANNEL} ${NAMED} 6`;
  equal(await system.allows({ name: NAMED, now: false }), false);
  deepEqual(android.heard.splice(0), [channel]);
  equal(await system.allows({ name: NAMED, now: true }), true);
  // The question of a newer Android comes only once the app has a channel.
  deepEqual(android.heard.splice(0), [channel, "asks"]);
  equal(await system.allows({ name: NAMED, now: true }), true);
  deepEqual(android.heard.splice(0), [channel]);
  android.granted = false;
  android.canAskAgain = false;
  equal(await system.allows({ name: NAMED, now: true }), false);
  deepEqual(android.heard.splice(0), [channel]);
});

void test("notifications turned off for the app's channel alone count as refused", async () => {
  android.granted = true;
  android.importance = 2;
  equal(await system.allows({ name: NAMED, now: true }), false);
  android.importance = 4;
  equal(await system.allows({ name: NAMED, now: true }), true);
});

void test("the address of the app is Google's, or why there is none", async () => {
  deepEqual(await system.address(), { at: "google-token" });
  android.fault = failed("SERVICE_NOT_AVAILABLE");
  equal(await system.address(), "systemAway");
  android.fault = failed("MISSING_INSTANCEID_SERVICE");
  equal(await system.address(), "noGoogle");
  android.fault = new Error("Unable to get Firebase Messaging instance.");
  await rejects(async () => system.address(), android.fault);
});

void test("a tap opens its application, also the one that started the app", async () => {
  android.started = tap("7");
  const opened: (string | undefined)[] = [];
  const ends = await system.follows({
    opens: ({ application }) => void opened.push(application),
    shows: () => true,
  });
  deepEqual(opened, ["7"]);
  for (const tapped of android.taps) tapped(tap("8"));
  deepEqual(opened, ["7", "8"]);
  ends();
  equal(android.taps.size, 0);
});

void test("the phone's settings open at the app's notifications, or else at the app", async () => {
  const page =
    "android.settings.APP_NOTIFICATION_SETTINGS android.provider.extra.APP_PACKAGE=com.applycalm.mobile";
  android.heard.length = 0;
  await openNoticeSettings();
  deepEqual(android.heard.splice(0), [page]);
  android.page = false;
  await openNoticeSettings();
  deepEqual(android.heard.splice(0), [page, "the app's own page"]);
});
