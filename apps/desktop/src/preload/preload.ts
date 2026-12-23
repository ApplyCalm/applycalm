// Runs in the page's sandbox before the page. It hands the page these calls and nothing else.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import { parseSavedAnswers } from "../shared/answers.ts";
import { parseListedApplications } from "../shared/applications.ts";
import { CHANNELS, type ApplyCalmBridge } from "../shared/bridge.ts";
import {
  parsePageFindEvent,
  parsePageKey,
  parsePicture,
  parseTabState,
} from "../shared/browser.ts";
import { parsePagePointEvent } from "../shared/page-point.ts";
import { parsePrintableCv, parseSavedPdf, parseSheetPicture } from "../shared/cv-sheet.ts";
import { parseCvRows, parseCvToEdit, parseOwnFileAdded } from "../shared/cvs.ts";
import { parseErrorsSeen } from "../shared/errors.ts";
import { FOLLOW_UP_CHANNELS, type FollowUpBridge } from "../shared/follow-ups.ts";
import {
  parseFollowed,
  parseFollowState,
  parseStartFound,
  SCOUT_CHANNELS,
  type ScoutBridge,
} from "../shared/scout.ts";
import { LINK_CHANNELS, parseJobLink } from "../shared/job-link.ts";
import { parseCvFileRows } from "../shared/import.ts";
import { parseFindResult, parseSaveResult } from "../shared/import-review.ts";
import { parseHelperAsked } from "../shared/helper-calls.ts";
import {
  parseApplicationId,
  parseBrowserActivity,
  parseJobActivity,
  parseJobView,
  parseOpenEmailResult,
  parseSaveTabJobResult,
  parseStartResult,
} from "../shared/job.ts";
import {
  parseDocumentText,
  parsePictureAddress,
  parsePicturesAnswer,
} from "../shared/job-pictures.ts";
import { parseJobId, parseProfileView } from "../shared/profile.ts";
import { parseRecord } from "../shared/record.ts";
import {
  parseCliCatalog,
  parseCliFound,
  parseOpenCodeModels,
  parsePiModels,
  parseCodexAccountAdded,
  parseLoadedSettings,
  parseSettings,
} from "../shared/settings.ts";
import {
  parseProviderInstallResult,
  parseProviderSignInPage,
  parseProviderSignInResult,
  parseProviderSignOutResult,
  parseProvidersOverview,
} from "../shared/providers.ts";
import {
  parseCodexBinaryChoice,
  parseCodexDefaultHolder,
  parseCodexOverview,
  parseCodexSignInLinkResult,
  parseCodexSignInPage,
  parseCodexSignInResult,
  parseCodexSignOutResult,
  parseCodexStatus,
  parseConfirmedSites,
  parseDiagnosticsText,
  parseExportResult,
} from "../shared/settings-info.ts";
import { parseSavedSearches, parseSearchId } from "../shared/searches.ts";
import { parsePhones, PHONE_CHANNELS } from "../shared/phones.ts";
import { parseMatchedIds, parseThreadStates } from "../shared/threads.ts";
import { parseBackupChoice } from "../shared/backup.ts";

async function answeredTrue(channel: string, input?: unknown): Promise<boolean> {
  return (await ipcRenderer.invoke(channel, input)) === true;
}

async function done(channel: string, input?: unknown): Promise<void> {
  await ipcRenderer.invoke(channel, input);
}

const bridge: ApplyCalmBridge & FollowUpBridge & ScoutBridge = {
  getSettings: async () => parseLoadedSettings(await ipcRenderer.invoke(CHANNELS.getSettings)),
  changeSettings: async (change) =>
    parseSettings(await ipcRenderer.invoke(CHANNELS.changeSettings, change)),
  openPage: (typed) => answeredTrue(CHANNELS.openPage, typed),
  openSearchLink: (ask) => answeredTrue(CHANNELS.openSearchLink, ask),
  placeBrowser: (bounds) => done(CHANNELS.placeBrowser, bounds),
  goBack: () => done(CHANNELS.goBack),
  goForward: () => done(CHANNELS.goForward),
  reload: () => done(CHANNELS.reload),
  showTab: (index) => done(CHANNELS.showTab, index),
  closeTab: (id) => done(CHANNELS.closeTab, id),
  setTabLook: (look) => done(CHANNELS.setTabLook, look),
  pictureTab: async () => parsePicture(await ipcRenderer.invoke(CHANNELS.pictureTab)) ?? undefined,
  reviewForm: (application) => answeredTrue(CHANNELS.reviewForm, application),
  findOnPage: (ask) => done(CHANNELS.findOnPage, ask),
  stopFind: (toPage) => answeredTrue(CHANNELS.stopFind, toPage),
  onPageFind: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) => listener(parsePageFindEvent(raw));
    ipcRenderer.on(CHANNELS.pageFind, receive);
    return () => ipcRenderer.off(CHANNELS.pageFind, receive);
  },
  focusPage: () => answeredTrue(CHANNELS.focusPage),
  pointAtPage: (ask) => answeredTrue(CHANNELS.pointAtPage, ask),
  stopPointing: (which) => done(CHANNELS.stopPointing, which),
  stepPoint: (by) => done(CHANNELS.stepPoint, by),
  pickPoint: () => done(CHANNELS.pickPoint),
  onPagePoint: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) => listener(parsePagePointEvent(raw));
    ipcRenderer.on(CHANNELS.pagePoint, receive);
    return () => ipcRenderer.off(CHANNELS.pagePoint, receive);
  },
  onPageKey: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) => listener(parsePageKey(raw));
    ipcRenderer.on(CHANNELS.pageKey, receive);
    return () => ipcRenderer.off(CHANNELS.pageKey, receive);
  },
  onTabState: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) => listener(parseTabState(raw));
    ipcRenderer.on(CHANNELS.tabState, receive);
    return () => ipcRenderer.off(CHANNELS.tabState, receive);
  },
  getTabState: async () => {
    const raw: unknown = await ipcRenderer.invoke(CHANNELS.getTabState);
    return raw === null ? undefined : parseTabState(raw);
  },
  getProfile: async () => parseProfileView(await ipcRenderer.invoke(CHANNELS.getProfile)),
  saveContact: async (input) =>
    parseProfileView(await ipcRenderer.invoke(CHANNELS.saveContact, input)),
  savePreferences: async (input) =>
    parseProfileView(await ipcRenderer.invoke(CHANNELS.savePreferences, input)),
  saveSetupFacts: async (input) =>
    parseProfileView(await ipcRenderer.invoke(CHANNELS.saveSetupFacts, input)),
  saveJob: async (input) => parseJobId(await ipcRenderer.invoke(CHANNELS.saveJob, input)),
  saveEntry: async (input) => parseProfileView(await ipcRenderer.invoke(CHANNELS.saveEntry, input)),
  saveJobWork: async (input) =>
    parseProfileView(await ipcRenderer.invoke(CHANNELS.saveJobWork, input)),
  saveStudy: async (input) => parseProfileView(await ipcRenderer.invoke(CHANNELS.saveStudy, input)),
  saveCertification: async (input) =>
    parseProfileView(await ipcRenderer.invoke(CHANNELS.saveCertification, input)),
  removeFromProfile: async (id) =>
    parseProfileView(await ipcRenderer.invoke(CHANNELS.removeFromProfile, id)),
  startCvImport: () => done(CHANNELS.startCvImport),
  chooseCvFiles: async () => parseCvFileRows(await ipcRenderer.invoke(CHANNELS.chooseCvFiles)),
  addCvFiles: async (files) =>
    parseCvFileRows(await ipcRenderer.invoke(CHANNELS.addCvFiles, files)),
  removeCvFile: async (id) => parseCvFileRows(await ipcRenderer.invoke(CHANNELS.removeCvFile, id)),
  findCvEntries: async () => parseFindResult(await ipcRenderer.invoke(CHANNELS.findCvEntries)),
  confirmCodexProvider: async () =>
    parseFindResult(await ipcRenderer.invoke(CHANNELS.confirmCodexProvider)),
  stopCvImport: () => done(CHANNELS.stopCvImport),
  saveCvImport: async (input) =>
    parseSaveResult(await ipcRenderer.invoke(CHANNELS.saveCvImport, input)),
  listCvs: async () => parseCvRows(await ipcRenderer.invoke(CHANNELS.listCvs)),
  cvToEdit: async (id) => parseCvToEdit(await ipcRenderer.invoke(CHANNELS.cvToEdit, id)),
  saveCv: (input) => done(CHANNELS.saveCv, input),
  chooseCvTemplate: (input) => done(CHANNELS.chooseCvTemplate, input),
  addCvOwnFile: async (id) =>
    parseOwnFileAdded(await ipcRenderer.invoke(CHANNELS.addCvOwnFile, id)),
  chooseCvSent: (input) => done(CHANNELS.chooseCvSent, input),
  showCvOwnFile: (id) => done(CHANNELS.showCvOwnFile, id),
  removeCv: (id) => done(CHANNELS.removeCv, id),
  cvSheet: async (input) => parseSheetPicture(await ipcRenderer.invoke(CHANNELS.cvSheet, input)),
  listApplications: async () =>
    parseListedApplications(await ipcRenderer.invoke(CHANNELS.listApplications)),
  searchApplications: async (query) =>
    parseMatchedIds(await ipcRenderer.invoke(CHANNELS.searchApplications, query)),
  listThreadStates: async () =>
    parseThreadStates(await ipcRenderer.invoke(CHANNELS.listThreadStates)),
  setPinned: (input) => done(CHANNELS.setPinned, input),
  setSnoozed: (input) => done(CHANNELS.setSnoozed, input),
  setSettled: (input) => done(CHANNELS.setSettled, input),
  setFollowUp: (input) => done(FOLLOW_UP_CHANNELS.set, input),
  deleteApplication: (application) => done(CHANNELS.deleteApplication, application),
  listSearches: async () => parseSavedSearches(await ipcRenderer.invoke(CHANNELS.listSearches)),
  addSearch: async (name) => parseSearchId(await ipcRenderer.invoke(CHANNELS.addSearch, name)),
  renameSearch: (input) => done(CHANNELS.renameSearch, input),
  moveSearch: (input) => done(CHANNELS.moveSearch, input),
  removeSearch: (search) => done(CHANNELS.removeSearch, search),
  putInSearch: (input) => done(CHANNELS.putInSearch, input),
  pickSearchAgent: (pick) => answeredTrue(CHANNELS.pickSearchAgent, pick),
  dropSearchAgent: (search) => done(CHANNELS.dropSearchAgent, search),
  onSearchesChanged: (listener) => {
    const receive = () => listener();
    ipcRenderer.on(CHANNELS.searchesChanged, receive);
    return () => ipcRenderer.off(CHANNELS.searchesChanged, receive);
  },
  listFollowed: async () => parseFollowed(await ipcRenderer.invoke(SCOUT_CHANNELS.list)),
  followEmployer: (follow) => answeredTrue(SCOUT_CHANNELS.follow, follow),
  followState: async (application) =>
    parseFollowState(await ipcRenderer.invoke(SCOUT_CHANNELS.followState, application)),
  followFrom: (application) => done(SCOUT_CHANNELS.followFrom, application),
  changeFollowedWords: (change) => done(SCOUT_CHANNELS.changeWords, change),
  stopFollowing: (employer) => done(SCOUT_CHANNELS.stop, employer),
  startFoundJob: async (job) =>
    parseStartFound(await ipcRenderer.invoke(SCOUT_CHANNELS.start, job)),
  dismissFoundJob: (job) => done(SCOUT_CHANNELS.dismiss, job),
  onFollowedChanged: (listener) => {
    const receive = () => listener();
    ipcRenderer.on(SCOUT_CHANNELS.changed, receive);
    return () => ipcRenderer.off(SCOUT_CHANNELS.changed, receive);
  },
  getPhones: async () => parsePhones(await ipcRenderer.invoke(PHONE_CHANNELS.getPhones)),
  turnPhoneAccess: (on) => done(PHONE_CHANNELS.turnPhoneAccess, on),
  otherPhonePort: () => done(PHONE_CHANNELS.otherPhonePort),
  showPhoneCode: () => done(PHONE_CHANNELS.showPhoneCode),
  stopPairing: () => done(PHONE_CHANNELS.stopPairing),
  answerPhone: (answer) => done(PHONE_CHANNELS.answerPhone, answer),
  removePhone: (id) => done(PHONE_CHANNELS.removePhone, id),
  onPhonesChanged: (listener) => {
    const receive = () => listener();
    ipcRenderer.on(PHONE_CHANNELS.phonesChanged, receive);
    return () => ipcRenderer.off(PHONE_CHANNELS.phonesChanged, receive);
  },
  startJob: async (sent, to, search = null) =>
    parseStartResult(await ipcRenderer.invoke(CHANNELS.startJob, { sent, to, search })),
  saveTabJob: async (search = null) =>
    parseSaveTabJobResult(await ipcRenderer.invoke(CHANNELS.saveTabJob, search)),
  getJob: async (application) =>
    parseJobView(await ipcRenderer.invoke(CHANNELS.getJob, application)),
  getJobActivity: async (application) =>
    parseJobActivity(await ipcRenderer.invoke(CHANNELS.getJobActivity, application)),
  stopJob: (application, turnId) => done(CHANNELS.stopJob, { application, turnId }),
  stopHelper: (application, helper) => done(CHANNELS.stopHelper, { application, helper }),
  askHelper: async (ask) => parseHelperAsked(await ipcRenderer.invoke(CHANNELS.askHelper, ask)),
  answerHelper: (answer) => done(CHANNELS.answerHelper, answer),
  answerApproval: (application, given) => done(CHANNELS.answerApproval, { application, ...given }),
  tryJobAgain: (application, searchModel = null) =>
    done(CHANNELS.tryJobAgain, { application, searchModel }),
  confirmJobProvider: (application) => done(CHANNELS.confirmJobProvider, application),
  pickJobAgent: (pick) => answeredTrue(CHANNELS.pickJobAgent, pick),
  answerSite: (answer) => done(CHANNELS.answerSite, answer),
  chooseCv: (choice) => done(CHANNELS.chooseCv, choice),
  skipJob: (application) => done(CHANNELS.skipJob, application),
  approveCv: (approval) => answeredTrue(CHANNELS.approveCv, approval),
  askCvChanges: (ask) => answeredTrue(CHANNELS.askCvChanges, ask),
  keepCvSwitches: (switches) => done(CHANNELS.keepCvSwitches, switches),
  getBrowserActivity: async () =>
    parseBrowserActivity(await ipcRenderer.invoke(CHANNELS.getBrowserActivity)),
  takeControl: (application, turnId) => done(CHANNELS.takeControl, { application, turnId }),
  handBack: (application) => done(CHANNELS.handBack, application),
  sendHeldForm: (send) => done(CHANNELS.sendHeldForm, send),
  answerQuestion: (answer) => done(CHANNELS.answerQuestion, answer),
  answerQuestionPictures: async (answer) =>
    parsePicturesAnswer(await ipcRenderer.invoke(CHANNELS.answerQuestionPictures, answer)),
  sendJobMessage: (message) => done(CHANNELS.sendJobMessage, message),
  sendJobPictures: async (message) =>
    parsePicturesAnswer(await ipcRenderer.invoke(CHANNELS.sendJobPictures, message)),
  editJobMessage: (edit) => answeredTrue(CHANNELS.editJobMessage, edit),
  removeJobMessage: (of) => answeredTrue(CHANNELS.removeJobMessage, of),
  steerJobMessage: (of) => answeredTrue(CHANNELS.steerJobMessage, of),
  clearJobMessages: (application) => answeredTrue(CHANNELS.clearJobMessages, application),
  jobDocument: async (ask) =>
    parseDocumentText(await ipcRenderer.invoke(CHANNELS.jobDocument, ask)),
  jobPicture: async (ask) =>
    parsePictureAddress(await ipcRenderer.invoke(CHANNELS.jobPicture, ask)),
  formPicture: async (ask) =>
    parsePictureAddress(await ipcRenderer.invoke(CHANNELS.formPicture, ask)),
  moveApplication: (move) => answeredTrue(CHANNELS.moveApplication, move),
  undoArchive: (application) => answeredTrue(CHANNELS.undoArchive, application),
  renameApplication: (input) => done(CHANNELS.renameApplication, input),
  copyText: (text) => done(CHANNELS.copyText, text),
  getRecord: async (application) =>
    parseRecord(await ipcRenderer.invoke(CHANNELS.getRecord, application)),
  checkPosting: (application) => done(CHANNELS.checkPosting, application),
  savedCv: async (application) =>
    parsePrintableCv(await ipcRenderer.invoke(CHANNELS.savedCv, application)),
  showCvFile: (application) => done(CHANNELS.showCvFile, application),
  savedCvPdf: async (application) =>
    parseSavedPdf(await ipcRenderer.invoke(CHANNELS.savedCvPdf, application)),
  openEmailDraft: async (application) =>
    parseOpenEmailResult(await ipcRenderer.invoke(CHANNELS.openEmailDraft, application)),
  getCodexStatus: async () => parseCodexStatus(await ipcRenderer.invoke(CHANNELS.getCodexStatus)),
  getCodexOverview: async (account) =>
    parseCodexOverview(await ipcRenderer.invoke(CHANNELS.getCodexOverview, account)),
  getCodexDefaultHolder: async () =>
    parseCodexDefaultHolder(await ipcRenderer.invoke(CHANNELS.getCodexDefaultHolder)),
  chooseCodexBinary: async () =>
    parseCodexBinaryChoice(await ipcRenderer.invoke(CHANNELS.chooseCodexBinary)),
  getPiModels: async (mode) => parsePiModels(await ipcRenderer.invoke(CHANNELS.getPiModels, mode)),
  getOpenCodeModels: async (source) =>
    parseOpenCodeModels(await ipcRenderer.invoke(CHANNELS.getOpenCodeModels, source)),
  getCliProviders: async () => parseCliFound(await ipcRenderer.invoke(CHANNELS.getCliProviders)),
  getCliModels: async (request) =>
    parseCliCatalog(await ipcRenderer.invoke(CHANNELS.getCliModels, request)),
  getProviders: async (only) =>
    parseProvidersOverview(await ipcRenderer.invoke(CHANNELS.getProviders, only)),
  installProvider: async (id) =>
    parseProviderInstallResult(await ipcRenderer.invoke(CHANNELS.installProvider, id)),
  cancelProviderInstall: (id) => done(CHANNELS.cancelProviderInstall, id),
  openProviderGuide: (id) => done(CHANNELS.openProviderGuide, id),
  openDataControls: () => done(CHANNELS.openDataControls),
  signInProvider: async (request) =>
    parseProviderSignInResult(await ipcRenderer.invoke(CHANNELS.signInProvider, request)),
  cancelProviderSignIn: (provider) => done(CHANNELS.cancelProviderSignIn, provider),
  onProviderSignInPage: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) =>
      listener(parseProviderSignInPage(raw));
    ipcRenderer.on(CHANNELS.providerSignInPage, receive);
    return () => ipcRenderer.off(CHANNELS.providerSignInPage, receive);
  },
  openProviderSignIn: async (provider) =>
    parseCodexSignInLinkResult(await ipcRenderer.invoke(CHANNELS.openProviderSignIn, provider)),
  copyProviderSignInLink: async (provider) =>
    parseCodexSignInLinkResult(await ipcRenderer.invoke(CHANNELS.copyProviderSignInLink, provider)),
  signOutProvider: async (provider) =>
    parseProviderSignOutResult(await ipcRenderer.invoke(CHANNELS.signOutProvider, provider)),
  signOutCodex: async (account, defaultId) =>
    parseCodexSignOutResult(
      await ipcRenderer.invoke(CHANNELS.signOutCodex, { account, defaultId: defaultId ?? null }),
    ),
  signInCodex: async (account, defaultId) =>
    parseCodexSignInResult(
      await ipcRenderer.invoke(CHANNELS.signInCodex, { account, defaultId: defaultId ?? null }),
    ),
  signInCodexKey: async (account, apiKey, defaultId) =>
    parseCodexSignInResult(
      await ipcRenderer.invoke(CHANNELS.signInCodexKey, {
        account,
        apiKey,
        defaultId: defaultId ?? null,
      }),
    ),
  cancelCodexSignIn: () => done(CHANNELS.cancelCodexSignIn),
  onCodexSignInPage: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) => listener(parseCodexSignInPage(raw));
    ipcRenderer.on(CHANNELS.codexSignInPage, receive);
    return () => ipcRenderer.off(CHANNELS.codexSignInPage, receive);
  },
  openCodexSignIn: async () =>
    parseCodexSignInLinkResult(await ipcRenderer.invoke(CHANNELS.openCodexSignIn)),
  copyCodexSignInLink: async () =>
    parseCodexSignInLinkResult(await ipcRenderer.invoke(CHANNELS.copyCodexSignInLink)),
  addCodexAccount: async (request) =>
    parseCodexAccountAdded(await ipcRenderer.invoke(CHANNELS.addCodexAccount, request)),
  renameCodexAccount: async (request) =>
    parseSettings(await ipcRenderer.invoke(CHANNELS.renameCodexAccount, request)),
  colourCodexAccount: async (request) =>
    parseSettings(await ipcRenderer.invoke(CHANNELS.colourCodexAccount, request)),
  showCodexDetails: async (request) =>
    parseSettings(await ipcRenderer.invoke(CHANNELS.showCodexDetails, request)),
  removeCodexAccount: async (id) => {
    const result: unknown = await ipcRenderer.invoke(CHANNELS.removeCodexAccount, id);
    return result === "busy" ? result : parseSettings(result);
  },
  chooseCodexAccount: async (account) =>
    parseSettings(await ipcRenderer.invoke(CHANNELS.chooseCodexAccount, account)),
  chooseCodexHome: async () =>
    parseCodexBinaryChoice(await ipcRenderer.invoke(CHANNELS.chooseCodexHome)),
  listConfirmedSites: async () =>
    parseConfirmedSites(await ipcRenderer.invoke(CHANNELS.listConfirmedSites)),
  revokeConfirmedSite: (id) => done(CHANNELS.revokeConfirmedSite, id),
  copyDiagnostics: async () =>
    parseDiagnosticsText(await ipcRenderer.invoke(CHANNELS.copyDiagnostics)),
  exportWorkspace: async () =>
    parseExportResult(await ipcRenderer.invoke(CHANNELS.exportWorkspace)),
  chooseBackup: async () => parseBackupChoice(await ipcRenderer.invoke(CHANNELS.chooseBackup)),
  restoreBackup: () => done(CHANNELS.restoreBackup),
  listSavedAnswers: async () =>
    parseSavedAnswers(await ipcRenderer.invoke(CHANNELS.listSavedAnswers)),
  editSavedAnswer: (edit) => done(CHANNELS.editSavedAnswer, edit),
  removeSavedAnswer: (id) => done(CHANNELS.removeSavedAnswer, id),
  onJobChanged: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) => listener(parseApplicationId(raw));
    ipcRenderer.on(CHANNELS.jobChanged, receive);
    return () => ipcRenderer.off(CHANNELS.jobChanged, receive);
  },
  onOpenApplication: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) => listener(parseApplicationId(raw));
    ipcRenderer.on(CHANNELS.openApplication, receive);
    return () => ipcRenderer.off(CHANNELS.openApplication, receive);
  },
  onOpenFollowUps: (listener) => {
    const receive = (_event: IpcRendererEvent, raw: unknown) =>
      listener(raw === null ? null : parseApplicationId(raw));
    ipcRenderer.on(FOLLOW_UP_CHANNELS.open, receive);
    return () => ipcRenderer.off(FOLLOW_UP_CHANNELS.open, receive);
  },
  takeJobLink: async () => parseJobLink(await ipcRenderer.invoke(LINK_CHANNELS.take)) ?? undefined,
  onJobLink: (listener) => {
    const receive = () => listener();
    ipcRenderer.on(LINK_CHANNELS.came, receive);
    return () => ipcRenderer.off(LINK_CHANNELS.came, receive);
  },
  copyJobBookmark: () => answeredTrue(LINK_CHANNELS.copyBookmark),
  getErrors: async () => parseErrorsSeen(await ipcRenderer.invoke(CHANNELS.getErrors)) ?? undefined,
  dismissErrors: () => done(CHANNELS.dismissErrors),
  showErrorLog: () => done(CHANNELS.showErrorLog),
  onErrorsChanged: (listener) => {
    const receive = () => listener();
    ipcRenderer.on(CHANNELS.errorsChanged, receive);
    return () => ipcRenderer.off(CHANNELS.errorsChanged, receive);
  },
};

// Retire old catalogs before the page asks for replacements, even with the menu shut.
window.addEventListener("focus", () => {
  void done(CHANNELS.getPiModels, "retire");
  void done(CHANNELS.getOpenCodeModels, "retire");
});
contextBridge.exposeInMainWorld("applycalm", bridge);
