// What the detailed activity view says of a call the agent made of one of ApplyCalm's tools
// (T3_FEATURES, tool-call display modes): what the agent did, and what came of it. Both are one of
// a few names, so a run keeps no word of a page, of the person or of the agent with a call.
import { Schema } from "effect";

/** What the agent did, or tried to do, with one of ApplyCalm's tools. */
export const CallDid = Schema.Literals([
  "readPage",
  "openPage",
  "type",
  "choose",
  "tick",
  "untick",
  "attach",
  "scroll",
  "pressButton",
  "pressKey",
  "keepJob",
  "findRoute",
  "askSite",
  "readProfile",
  "searchExperience",
  "listCvs",
  "suggestCv",
  "changeCv",
  "findAnswers",
  "askPerson",
  "tellPerson",
  "handOver",
  "readPlaybook",
  "preparePack",
  "draftEmail",
  "startHelper",
  "checkHelper",
]);
export type CallDid = typeof CallDid.Type;

/**
 * What came of it: done, or why not. `failed` is any reason with no words of its own, as when a
 * tool refuses what the agent gave it.
 */
export const CallCame = Schema.Literals([
  "done",
  "personsTab",
  "personsButton",
  "pageSends",
  "sendsNotHeld",
  "personsField",
  "siteNotConfirmed",
  "boxWaits",
  "readAgain",
  "noPage",
  "notPublic",
  // An organisation keeps the agent off the site.
  "managedSite",
  "addressRefused",
  "fileAddress",
  "pageStays",
  "noOption",
  "notHeld",
  "notThere",
  "fileRefused",
  "notAllowed",
  // The agent looked at the person's other applications before it.
  "afterLook",
  "failed",
]);
export type CallCame = typeof CallCame.Type;
