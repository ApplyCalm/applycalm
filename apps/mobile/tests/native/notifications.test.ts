// What Android's own part of the notifications is asked, and what the app makes of its answers. Bun
// cannot read React Native's own files, so the test plays the parts of them that this file uses.
import { deepEqual, equal, rejects } from "node:assert/strict";
import { test } from "node:test";
import { mock } from "bun:test";
import { CHANNEL } from "@applycalm/server-contract/channel";

const android = {
  /** What was asked of the phone, in turn. */
  heard: [] as string[],
  granted: false,
  canAskAgain: true,
  /** How loud the person left the app's notifications. */
  importance: 6,
  fault: undefined as Error | undefined,
  /** The tap that started the app, as Android hands it over at each start of the same task. */
  started: undefined as Response | undefined,
  /** Whether Android has the page that this intent names. */
  page: true,
  taps: new Set<(response: Response) => void>(),
  safe: new Map<string, string>(),
};
interface Response {
  readonly notification: {
    readonly date: number;
    readonly request: { readonly identifier: string; readonly content: { readonly data: unknown } };
  };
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
await mock.module("expo-secure-store", () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: async (name: string) => android.safe.get(name) ?? null,
  setItemAsync: async (name: string, text: string) => void android.safe.set(name, text),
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

/** A notification of `application` that the person tapped, which Google sent at `date`. */
const tap = (application: string, date: number, identifier = `0:${date}`): Response => ({
  notification: { date, request: { identifier, content: { data: { application } } } },
});

/** The app starts with what its safe holds. It gives the applications it opened, and how it ends. */
async function starts() {
  const opened: (string | undefined)[] = [];
  const ends = await system.follows({
    opens: ({ application }) => void opened.push(application),
    shows: () => true,
  });
  return { opened, ends };
}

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

void test("a tap opens its application once, also when Android starts the app with it again", async () => {
  android.started = tap("7", 1000);
  const first = await starts();
  deepEqual(first.opened, ["7"]);
  first.ends();
  // The person comes back from the list of recent apps, after Android ended the app.
  const again = await starts();
  deepEqual(again.opened, []);
  for (const tapped of android.taps) tapped(tap("8", 2000));
  deepEqual(again.opened, ["8"]);
  again.ends();
  android.started = tap("8", 2000);
  const later = await starts();
  deepEqual(later.opened, []);
  later.ends();
});

void test("a newer notification that took the place of one is a tap of its own", async () => {
  // The package gives one that came while the app was open the name of the place it takes.
  for (const date of [3000, 4000]) {
    android.started = tap("9", date, "application-9");
    const { opened, ends } = await starts();
    deepEqual(opened, ["9"]);
    ends();
  }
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
