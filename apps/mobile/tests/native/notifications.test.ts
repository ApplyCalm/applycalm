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
};
const NAMED = "Applications that need you";

await mock.module("react-native", () => ({ Platform: { OS: "android" } }));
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
  equal(await system.address(), "serverAway");
  android.fault = failed("MISSING_INSTANCEID_SERVICE");
  equal(await system.address(), "noGoogle");
  android.fault = new Error("Unable to get Firebase Messaging instance.");
  await rejects(async () => system.address(), android.fault);
});
