// The one place to ask whether ApplyCalm may do something by itself now (ARCHITECTURE §6.5).
import { app, net, powerMonitor } from "electron";
import { rulesOf, waitsNow } from "../shared/background.ts";
import { choicesOf } from "../shared/choices.ts";
import type { Settings } from "../shared/settings.ts";
import { lowPower } from "./low-power.ts";
import { type PostingWatch, postingWatch, type PostingWatchOptions } from "./posting-watch.ts";
import { type Computer, powerOf } from "./power-state.ts";
import { powerByFile } from "./test-run.ts";

// The posting watch looks for a job due each hour, so each is asked about on about its day.
const SWEEP_MS = 60 * 60 * 1000;

// What the last lock or unlock said. macOS and Windows send both. Before the first one, and on
// Linux, the system is asked, which right after an unlock can still answer "locked".
let screenLocked: boolean | undefined;

/** This computer, asked at the moment it matters, so nothing is polled. */
const HERE: Computer = {
  lowPower: () => lowPower(process.platform),
  locked: () => screenLocked ?? powerMonitor.getSystemIdleState(1) === "locked",
  onBattery: () => powerMonitor.isOnBatteryPower(),
  heat: () => (process.platform === "darwin" ? powerMonitor.getCurrentThermalState() : "unknown"),
  online: () => net.isOnline(),
};

// A test's computer is what the test says, whatever the one it runs on does.
const powerState = async () =>
  APPLYCALM_TEST_BUILD ? powerByFile(app.getPath("userData")) : powerOf(HERE);

/**
 * Whether work that nobody waits for may run now, by what the person chose under Background
 * activity. Ask right before each piece of such work, and never for what the person asked for.
 */
export const mayRunInBackground = async (settings: Settings): Promise<boolean> =>
  !waitsNow(rulesOf(choicesOf(settings).background), await powerState());

/**
 * The posting watch, which looks for a job due now, each hour, and as soon as the computer says
 * that what held it back may be over.
 */
export function watchPostings(
  options: Omit<PostingWatchOptions, "background"> & { readonly settings: () => Settings },
): PostingWatch {
  const { settings } = options;
  const watch = postingWatch({
    ...options,
    background: {
      mayRun: () => mayRunInBackground(settings()),
      checkDays: () => rulesOf(choicesOf(settings()).background).checkDays,
      online: HERE.online,
    },
  });
  const look = () => void watch.sweep();
  look();
  setInterval(look, SWEEP_MS);
  powerMonitor.on("resume", look);
  // Linux sends none of the three below, and there the hourly look finds what waited.
  powerMonitor.on("lock-screen", () => {
    screenLocked = true;
  });
  powerMonitor.on("unlock-screen", () => {
    screenLocked = false;
    look();
  });
  powerMonitor.on("on-ac", look);
  return watch;
}
