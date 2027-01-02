// The one connection and the one set of choices of this app, on the phone's own safe.
import { addressOf } from "@applycalm/server-contract/address";
import type { MeetKey } from "@applycalm/server-contract/meeting";
import { Platform } from "react-native";
import { LookDesk } from "./finds/look-desk.ts";
import { LookList } from "./finds/look-list.ts";
import { ApplicationList } from "@applycalm/core/phone-side/application-list";
import { CvCovers } from "./jobs/cv-covers.ts";
import { CvDesk } from "./jobs/cv-desk.ts";
import { CvList } from "./jobs/cv-list.ts";
import { JobDesk } from "@applycalm/core/phone-side/desk";
import { LinePresses } from "./jobs/line-presses.ts";
import { NewCv } from "./jobs/new-cv.ts";
import { NewNeeds } from "./jobs/new-needs.ts";
import type { Clock } from "@applycalm/core/phone-side/clock";
import { PhoneLink } from "@applycalm/core/phone-side/phone-link";
import { socketAt } from "@applycalm/core/phone-side/ways";
import { newServerKey, phoneCrypto, sha256Of } from "./native/phone-crypto.ts";
import { LivePage } from "@applycalm/core/phone-side/live/live-page";
import { LiveTabs } from "@applycalm/core/phone-side/live/tabs";
import { LockScreen } from "./lock-screen/lock-screen.ts";
import { iPhone } from "./native/live-activity.ts";
import { phoneNotifications } from "./native/notifications.ts";
import { RELEASED, SERVER } from "./notices/build.ts";
import { Notices } from "./notices/notices.ts";
import { MyProfile } from "./profile/my-profile.ts";
import { ProfileDesk } from "./profile/profile-desk.ts";
import { Landing } from "./parts/landing.ts";
import { safeBox } from "./native/safe-box.ts";
import { AppSettings } from "./settings/app-settings.ts";
import { VERSION } from "./version.ts";

const clock: Clock = {
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
  steady: () => performance.now(),
};

const server = addressOf(SERVER);
/** Whether this build can meet a computer at ApplyCalm's own server. */
export const SERVER_KNOWN = server !== undefined;
const meets = (address: string) => (key: MeetKey) => {
  const { url, headers } = socketAt({ address, version: VERSION }, key);
  return new WebSocket(url, undefined, { headers });
};

export const link = new PhoneLink(
  {
    crypto: phoneCrypto,
    digest: sha256Of,
    clock,
    meets: server === undefined ? undefined : meets(server),
  },
  safeBox("computer"),
);
export const landing = new Landing(clock);
export const desk = new JobDesk(link);
export const applicationList = new ApplicationList(link, clock);
export const cvList = new CvList(link);
export const cvDesk = new CvDesk(link);
/** The CV that the computer makes from a file of this phone. Its file shares the one way there. */
export const newCv = new NewCv(link, cvDesk.way);
export const cvCovers = new CvCovers(link.ask);
export const myProfile = new MyProfile(link);
export const profileDesk = new ProfileDesk(link, myProfile.tells);
export const lookList = new LookList(link);
export const lookDesk = new LookDesk(link, clock);
export const linePresses = new LinePresses(link);
/** An iPhone alone has such a status. */
export const lockScreen =
  iPhone === undefined ? undefined : new LockScreen({ link, clock, phone: iPhone, now: Date.now });
/** What the phone's system does with notifications, in a build that has the address of ApplyCalm's own
 * server. */
export const notifications = SERVER === "" ? undefined : phoneNotifications;
export const notices =
  notifications === undefined
    ? undefined
    : new Notices({
        link,
        clock,
        box: safeBox("notices"),
        system: notifications,
        lockScreen,
        server: async () => (await import("./notices/server.ts")).serverOf(SERVER, VERSION),
        newKey: newServerKey,
        now: Date.now,
        kind: Platform.OS === "ios" ? { system: "ios", sandbox: !RELEASED } : { system: "android" },
      });
export const newNeeds = new NewNeeds(link, clock);
/** A card that came up over a screen, which itself goes on taking presses. */
export const cardLanding = new Landing(clock);
/** What the screen before the person still sends before another one comes over it. */
export const beforeLeaving = new Set<() => Promise<void>>();
export const liveTabs = new LiveTabs(link, clock);
const cut = new Set<number>();
// Another computer's tabs can have the same numbers.
link.listen(() => link.view().state === "paired" || cut.clear());
/** The page of `application`, for one screen that shows it. */
export const livePage = (application: string) =>
  new LivePage(application, { link, tabs: liveTabs, clock, now: clock.steady, cut });
export const settings = new AppSettings(safeBox("settings"));
