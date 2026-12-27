// One desktop notification beside those of an application's own waits, by the person's choice for
// every other one. Nothing of it takes the focus until they press it.
import type { Banner, NoticeOptions } from "./notices.ts";
import type { DrawBanner, Notice } from "./telling.ts";

export interface OneBannerOptions extends Pick<NoticeOptions, "mode" | "inFront" | "beep"> {
  readonly draw: DrawBanner;
}

/** Draws the notification, or beeps alone where that is their choice or the app is in front. */
export function oneBanner(
  { mode, inFront, beep, draw }: OneBannerOptions,
  words: Omit<Notice, "application">,
  press: () => void,
): Banner | undefined {
  const how = mode();
  const sound = how === "sound" || how === "both";
  if (inFront() || how === "sound") {
    if (sound) beep();
    return undefined;
  }
  return how === "off" ? undefined : draw({ application: undefined, ...words }, sound, press);
}
