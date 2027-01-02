// The calls of a phone on the searches for jobs, for phone-calls.test.ts.
import {
  CV_PAGE,
  PHONE_CVS,
  PHONE_FINDS,
  PHONE_IMPORT,
  PHONE_PROFILE,
} from "../../src/main/phone-calls.ts";
import { CHANNELS } from "../../src/shared/bridge.ts";
import { FIND_CHANNELS } from "../../src/shared/find-jobs.ts";

/** Those calls, with the channel each reaches. */
export const FIND_CALLS: Readonly<Record<string, string>> = {
  getLook: PHONE_FINDS.look,
  listLooks: FIND_CHANNELS.list,
  lookAgain: PHONE_FINDS.again,
  sayNo: FIND_CHANNELS.sayNo,
  seeLook: FIND_CHANNELS.seen,
  startChosen: FIND_CHANNELS.start,
  stopLook: FIND_CHANNELS.stop,
};

/** Those on a new CV from a file on the phone, with the channel each reaches. */
export const IMPORT_CALLS: Readonly<Record<string, string>> = {
  addNewCvFile: PHONE_IMPORT.give,
  dropCvImport: PHONE_IMPORT.drop,
  getCvImport: PHONE_IMPORT.look,
  readCvImport: PHONE_IMPORT.read,
  saveCvImport: PHONE_IMPORT.save,
  stopCvImport: PHONE_IMPORT.stop,
};

/** The channels that only a phone's calls have, and every one of Find jobs. */
export const PHONE_ONLY: readonly string[] = [
  ...Object.values(PHONE_CVS),
  ...Object.values(PHONE_IMPORT),
  ...Object.values(PHONE_PROFILE),
  ...Object.values(PHONE_FINDS),
  ...Object.values(FIND_CHANNELS),
  CV_PAGE,
];

/** Whether the page gets a list on `channel`, which a phone hears less of. */
export const givesList = (channel: string): boolean =>
  [CHANNELS.listApplications, CHANNELS.listCvs, FIND_CHANNELS.list].some((one) => one === channel);
