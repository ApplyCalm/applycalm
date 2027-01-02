// An iPhone's Live Activity, as the lock screen's status uses it.
import { HandedLockScreen } from "@applycalm/core/phone-link/notices";
import { Schema } from "effect";
import { getLocales } from "expo-localization";
import type { LiveActivity } from "expo-widgets";
import { DynamicColorIOS, Platform } from "react-native";
import { addressOf } from "@applycalm/core/phone-link/app-address";
import type { Drawn } from "../lock-screen/AtWork.tsx";
import type { Content } from "@applycalm/core/phone-link/lock-screen";
import type { Phone, Status } from "../lock-screen/lock-screen.ts";
import { turnsAround } from "../languages.ts";
import { COLOURS, SPACE } from "../theme/tokens.ts";

/** Loaded once it is needed, as Android has no such part of the system. */
const factory = async () => (await import("../lock-screen/AtWork.tsx")).atWork;

/** One of the app's colours, which the system turns dark itself. An iPhone in light mode draws the
 * lock screen's card and the place beside the camera black, and tells the layout nothing of it. */
const themed = (name: "attention" | "progress") =>
  DynamicColorIOS({ light: COLOURS.light[name], dark: COLOURS.dark[name] });
/** Made as they are needed, as Android has no such colours and would end the app over them. */
const looks = (): Omit<Drawn, keyof Content> => ({
  colours: { needs: themed("attention"), works: themed("progress") },
  space: SPACE,
  turned: turnsAround(getLocales()),
});
const drawn = (content: Content): Drawn => ({ ...content, ...looks() });
/** The same, as the part that draws gets them: it is given all of it as JSON. */
const written = Schema.decodeUnknownSync(Schema.fromJsonString(HandedLockScreen.fields.looks));

/** What the system answers where Live Activities are off for this app, or on an old iPhone. */
const isRefusal = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ERR_LIVE_ACTIVITIES_NOT_SUPPORTED";

/** What the system answers of one that the person or time took away meanwhile. */
const isGone = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ERR_LIVE_ACTIVITY_NOT_FOUND";

const asStatus = (activity: LiveActivity<Drawn>): Status => ({
  id: activity.getId(),
  token: async () => {
    try {
      return await activity.getPushToken();
    } catch (error) {
      if (!isGone(error)) throw error;
      return null;
    }
  },
  onToken: (heard) => {
    const hearing = activity.addPushTokenListener(heard);
    return () => hearing.remove();
  },
  update: (content, old) => activity.update(drawn(content), old),
  end: async () => {
    try {
      await activity.end("immediate");
    } catch (error) {
      if (!isGone(error)) throw error;
    }
  },
});

const live = (): Phone => ({
  looks: written(JSON.stringify(looks())),
  start: async (content, old) => {
    try {
      // The address of a tap beside every line, and on the place beside the camera. It cannot change.
      return asStatus((await factory()).start(drawn(content), addressOf(), old));
    } catch (error) {
      if (isRefusal(error)) return undefined;
      throw error;
    }
  },
  running: async () => (await factory()).getInstances().map(asStatus),
});

/** An iPad has none before iPadOS 17, and no switch for it in its settings. */
const lacks = Platform.OS === "ios" && Platform.isPad && Number.parseInt(Platform.Version, 10) < 17;
export const iPhone = Platform.OS === "ios" && !lacks ? live() : undefined;
