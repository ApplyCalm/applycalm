// The words of the detailed view's rows: what the agent did with one of ApplyCalm's tools, or tried
// to do, and what came of it. Each key is written out, so the message check can find it (rule 23).
import type { CallCame, CallDid } from "@applycalm/core/run-calls";
import type { TFunction } from "i18next";
import type { CallRow } from "./call-row.ts";
import type { RunRow } from "../preview/model.ts";
import { stepWords } from "./words.ts";

const didWords = (t: TFunction): Record<CallDid, string> => ({
  readPage: t("feed.did.readPage"),
  openPage: t("feed.did.openPage"),
  type: t("feed.did.type"),
  choose: t("feed.did.choose"),
  tick: t("feed.did.tick"),
  untick: t("feed.did.untick"),
  attach: t("feed.did.attach"),
  scroll: t("feed.did.scroll"),
  pressButton: t("feed.did.pressButton"),
  pressKey: t("feed.did.pressKey"),
  keepJob: t("feed.did.keepJob"),
  findRoute: t("feed.did.findRoute"),
  askSite: t("feed.did.askSite"),
  readProfile: t("feed.did.readProfile"),
  searchExperience: t("feed.did.searchExperience"),
  listCvs: t("feed.did.listCvs"),
  suggestCv: t("feed.did.suggestCv"),
  changeCv: t("feed.did.changeCv"),
  findAnswers: t("feed.did.findAnswers"),
  askPerson: t("feed.did.askPerson"),
  tellPerson: t("feed.did.tellPerson"),
  handOver: t("feed.did.handOver"),
  readPlaybook: t("feed.did.readPlaybook"),
  preparePack: t("feed.did.preparePack"),
  draftEmail: t("feed.did.draftEmail"),
  startHelper: t("feed.did.startHelper"),
  checkHelper: t("feed.did.checkHelper"),
});

const triedWords = (t: TFunction): Record<CallDid, string> => ({
  readPage: t("feed.tried.readPage"),
  openPage: t("feed.tried.openPage"),
  type: t("feed.tried.type"),
  choose: t("feed.tried.choose"),
  tick: t("feed.tried.tick"),
  untick: t("feed.tried.untick"),
  attach: t("feed.tried.attach"),
  scroll: t("feed.tried.scroll"),
  pressButton: t("feed.tried.pressButton"),
  pressKey: t("feed.tried.pressKey"),
  keepJob: t("feed.tried.keepJob"),
  findRoute: t("feed.tried.findRoute"),
  askSite: t("feed.tried.askSite"),
  readProfile: t("feed.tried.readProfile"),
  searchExperience: t("feed.tried.searchExperience"),
  listCvs: t("feed.tried.listCvs"),
  suggestCv: t("feed.tried.suggestCv"),
  changeCv: t("feed.tried.changeCv"),
  findAnswers: t("feed.tried.findAnswers"),
  askPerson: t("feed.tried.askPerson"),
  tellPerson: t("feed.tried.tellPerson"),
  handOver: t("feed.tried.handOver"),
  readPlaybook: t("feed.tried.readPlaybook"),
  preparePack: t("feed.tried.preparePack"),
  draftEmail: t("feed.tried.draftEmail"),
  startHelper: t("feed.tried.startHelper"),
  checkHelper: t("feed.tried.checkHelper"),
});

const cameWords = (t: TFunction): Record<Exclude<CallCame, "done">, string> => ({
  personsTab: t("feed.came.personsTab"),
  personsButton: t("feed.came.personsButton"),
  pageSends: t("feed.came.pageSends"),
  sendsNotHeld: t("feed.came.sendsNotHeld"),
  personsField: t("feed.came.personsField"),
  siteNotConfirmed: t("feed.came.siteNotConfirmed"),
  boxWaits: t("feed.came.boxWaits"),
  readAgain: t("feed.came.readAgain"),
  noPage: t("feed.came.noPage"),
  notPublic: t("feed.came.notPublic"),
  managedSite: t("feed.came.managedSite"),
  addressRefused: t("feed.came.addressRefused"),
  fileAddress: t("feed.came.fileAddress"),
  pageStays: t("feed.came.pageStays"),
  noOption: t("feed.came.noOption"),
  notHeld: t("feed.came.notHeld"),
  notThere: t("feed.came.notThere"),
  fileRefused: t("feed.came.fileRefused"),
  notAllowed: t("feed.came.notAllowed"),
  afterLook: t("feed.came.afterLook"),
  failed: t("feed.came.failed"),
});

/** What a call's row says: what the agent did, with the field it filled, or why it did not. */
function callWords(t: TFunction, { did, came, detail }: CallRow) {
  if (came === "done") return { label: didWords(t)[did], detail };
  const reason = cameWords(t)[came];
  // The act itself happened before the page tried to send its form, so its field has a line too.
  if (came === "pageSends")
    return {
      label: didWords(t)[did],
      detail: detail === undefined ? reason : `${detail}\n${reason}`,
    };
  return { label: triedWords(t)[did], detail: reason };
}

/** What a row of a run says, in the simple view and the detailed one. */
export const rowWords = (t: TFunction, row: RunRow) =>
  "did" in row ? callWords(t, row) : { label: stepWords(t, row.step), detail: row.detail };
