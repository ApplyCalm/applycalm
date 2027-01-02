// What a quit waits for besides the turns at work (ARCHITECTURE §9; Next 94): the steps between one
// turn and the next, and what the page asked the app to keep, also when it asks as the app waits.
import { CHANNELS } from "../shared/bridge.ts";
import { FIND_CHANNELS } from "../shared/find-jobs.ts";
import { FOLLOW_UP_CHANNELS } from "../shared/follow-ups.ts";
import { FORM_CHANNELS } from "../shared/form-asks.ts";
import { FORK_CHANNELS } from "../shared/forks.ts";
import { LIMIT_CHANNELS } from "../shared/limits.ts";
import { OUTSIDE_CHANNELS } from "../shared/outside-agents.ts";
import { STASH_CHANNELS } from "../shared/message-stash.ts";
import { SCOUT_CHANNELS } from "../shared/scout.ts";
import { SIDE_CHANNELS } from "../shared/side-chat.ts";
import { PHONE_CHANNELS } from "../shared/phones.ts";
import { PROFILE_CHANNELS } from "../shared/profile-calls.ts";
import { RECORDING_CHANNELS } from "../shared/recording-calls.ts";
import { SETUP_CHANNELS } from "../shared/setup-calls.ts";
import { TOOL_CHANNELS } from "../shared/tool-calls.ts";
import { TWO_MODEL_CHANNELS } from "../shared/two-models.ts";
import { USAGE_CHANNELS } from "../shared/usage.ts";
import { LINE_CHANNELS } from "../shared/waiting-line.ts";
import { PHONE_CVS, PHONE_IMPORT, PHONE_PROFILE, RENAME_PHONE, START_LINK } from "./phone-calls.ts";

/** Work not over yet. Each piece leaves as it ends, well or not. */
export type UnderWay = Set<Promise<unknown>>;

/** Keeps `doing` in `work` until it is over, and answers as it answers. */
export function untilOver<T>(work: UnderWay | undefined, doing: Promise<T>): Promise<T> {
  if (work === undefined) return doing;
  const kept = doing.finally(() => work.delete(kept));
  work.add(kept);
  return kept;
}

/** Waits until `work` is empty, with what was added meanwhile. A failure is its own caller's. */
export async function allOver(work: UnderWay): Promise<void> {
  while (work.size > 0) await Promise.allSettled(work);
}

/** What the page asked to keep and the app has not finished. */
export const pageWork: UnderWay = new Set();

// The calls that keep what the person wrote, chose or approved, also on a phone. A read, a wait for
// a site and a box of the system's are not here, as a quit would wait for the person.
const KEEPS: ReadonlySet<string> = new Set([
  CHANNELS.startJob,
  CHANNELS.saveTabJob,
  CHANNELS.sendJobMessage,
  CHANNELS.sendJobPictures,
  CHANNELS.editJobMessage,
  CHANNELS.removeJobMessage,
  CHANNELS.steerJobMessage,
  CHANNELS.clearJobMessages,
  CHANNELS.rewindJobMessage,
  STASH_CHANNELS.put,
  STASH_CHANNELS.drop,
  CHANNELS.answerSite,
  CHANNELS.answerQuestion,
  CHANNELS.answerQuestionPictures,
  CHANNELS.chooseCv,
  CHANNELS.approveCv,
  CHANNELS.askCvChanges,
  CHANNELS.keepCvSwitches,
  CHANNELS.skipJob,
  LINE_CHANNELS.move,
  LINE_CHANNELS.leave,
  PROFILE_CHANNELS.add,
  PROFILE_CHANNELS.rename,
  PROFILE_CHANNELS.choose,
  PROFILE_CHANNELS.clear,
  PROFILE_CHANNELS.remove,
  PROFILE_CHANNELS.give,
  RECORDING_CHANNELS.remove,
  CHANNELS.handBack,
  CHANNELS.fillAgain,
  FORM_CHANNELS.askSiteAgain,
  FORM_CHANNELS.notArrived,
  CHANNELS.moveApplication,
  CHANNELS.undoArchive,
  CHANNELS.pickJobAgent,
  CHANNELS.pickNewAgent,
  CHANNELS.pickStepMode,
  CHANNELS.confirmJobProvider,
  CHANNELS.askHelper,
  CHANNELS.answerHelper,
  SIDE_CHANNELS.ask,
  SIDE_CHANNELS.clear,
  FORK_CHANNELS.forkApplication,
  FORK_CHANNELS.goOnPast,
  FORK_CHANNELS.chooseAnotherCv,
  FORK_CHANNELS.bringCvBack,
  FORK_CHANNELS.keepOwnCv,
  TWO_MODEL_CHANNELS.tailorWithTwo,
  TWO_MODEL_CHANNELS.keepCv,
  CHANNELS.setPinned,
  CHANNELS.setSnoozed,
  CHANNELS.setSettled,
  FOLLOW_UP_CHANNELS.set,
  CHANNELS.renameApplication,
  FIND_CHANNELS.add,
  FIND_CHANNELS.search,
  FIND_CHANNELS.confirm,
  FIND_CHANNELS.setWish,
  FIND_CHANNELS.addWish,
  FIND_CHANNELS.setFilter,
  FIND_CHANNELS.sayNo,
  FIND_CHANNELS.dropPage,
  FIND_CHANNELS.seen,
  FIND_CHANNELS.start,
  FIND_CHANNELS.forgetSite,
  SCOUT_CHANNELS.follow,
  SCOUT_CHANNELS.followFrom,
  SCOUT_CHANNELS.changeWords,
  SCOUT_CHANNELS.stop,
  SCOUT_CHANNELS.start,
  SCOUT_CHANNELS.dismiss,
  CHANNELS.deleteApplication,
  CHANNELS.addSearch,
  CHANNELS.renameSearch,
  CHANNELS.moveSearch,
  CHANNELS.removeSearch,
  CHANNELS.putInSearch,
  CHANNELS.pickSearchAgent,
  CHANNELS.dropSearchAgent,
  CHANNELS.saveCvImport,
  CHANNELS.saveCv,
  CHANNELS.chooseCvTemplate,
  CHANNELS.chooseCvSent,
  CHANNELS.removeCv,
  CHANNELS.saveContact,
  CHANNELS.savePreferences,
  CHANNELS.saveSetupFacts,
  CHANNELS.saveJob,
  CHANNELS.saveEntry,
  CHANNELS.saveJobWork,
  CHANNELS.saveStudy,
  CHANNELS.saveCertification,
  CHANNELS.removeFromProfile,
  CHANNELS.editSavedAnswer,
  CHANNELS.removeSavedAnswer,
  CHANNELS.changeSettings,
  LIMIT_CHANNELS.wait,
  LIMIT_CHANNELS.callOff,
  LIMIT_CHANNELS.goOnWith,
  SETUP_CHANNELS.add,
  SETUP_CHANNELS.look,
  SETUP_CHANNELS.remove,
  TOOL_CHANNELS.change,
  CHANNELS.addCodexAccount,
  CHANNELS.renameCodexAccount,
  CHANNELS.colourCodexAccount,
  CHANNELS.showCodexDetails,
  CHANNELS.removeCodexAccount,
  CHANNELS.chooseCodexAccount,
  CHANNELS.revokeConfirmedSite,
  PHONE_CHANNELS.turnPhoneAccess,
  PHONE_CHANNELS.turnPhonesAway,
  PHONE_CHANNELS.answerPhone,
  PHONE_CHANNELS.removePhone,
  OUTSIDE_CHANNELS.turn,
  OUTSIDE_CHANNELS.otherPort,
  OUTSIDE_CHANNELS.revoke,
  OUTSIDE_CHANNELS.answer,
  USAGE_CHANNELS.clear,
  USAGE_CHANNELS.keepFor,
  USAGE_CHANNELS.setPrice,
  USAGE_CHANNELS.dropPrice,
  START_LINK,
  RENAME_PHONE,
  PHONE_CVS.save,
  PHONE_CVS.send,
  PHONE_CVS.give,
  PHONE_CVS.remove,
  PHONE_IMPORT.save,
  PHONE_PROFILE.contact,
  PHONE_PROFILE.preferences,
  PHONE_PROFILE.job,
  PHONE_PROFILE.work,
  PHONE_PROFILE.entry,
  PHONE_PROFILE.study,
  PHONE_PROFILE.certification,
  PHONE_PROFILE.remove,
]);

/** The work a call on `channel` counts among, if it keeps something. */
export const workOf = (channel: string): UnderWay | undefined =>
  KEEPS.has(channel) ? pageWork : undefined;
