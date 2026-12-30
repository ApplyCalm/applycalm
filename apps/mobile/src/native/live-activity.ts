// An iPhone's Live Activity, as the lock screen's status uses it.
import { DynamicColorIOS, Platform } from "react-native";
import { addressOf } from "../lock-screen/address.ts";
import type { Drawn } from "../lock-screen/AtWork.tsx";
import type { Content } from "../lock-screen/content.ts";
import type { Phone } from "../lock-screen/lock-screen.ts";
import { COLOURS, SPACE } from "../theme/tokens.ts";

/** Loaded once it is needed, as Android has no such part of the system. */
const factory = async () => (await import("../lock-screen/AtWork.tsx")).atWork;

/** One of the app's colours, which the system turns dark itself. An iPhone in light mode draws the
 * lock screen's card and the place beside the camera black, and tells the layout nothing of it. */
const themed = (name: "attention" | "progress") =>
  DynamicColorIOS({ light: COLOURS.light[name], dark: COLOURS.dark[name] });
const drawn = (content: Content): Drawn => ({
  ...content,
  colours: { needs: themed("attention"), works: themed("progress") },
  space: SPACE,
});

/** What the system answers where Live Activities are off for this app, or on an old iPhone. */
const isRefusal = (error: unknown): boolean =>
  error instanceof Error && "code" in error && error.code === "ERR_LIVE_ACTIVITIES_NOT_SUPPORTED";

const live: Phone = {
  start: async (content, old) => {
    try {
      // The address of a tap beside every line, and on the place beside the camera. It cannot change.
      (await factory()).start(drawn(content), addressOf(), old);
      return true;
    } catch (error) {
      if (isRefusal(error)) return false;
      throw error;
    }
  },
  running: async () =>
    (await factory()).getInstances().map((status) => ({
      update: (content, old) => status.update(drawn(content), old),
      end: () => status.end("immediate"),
    })),
};

export const iPhone = Platform.OS === "ios" ? live : undefined;
