// What the preload script gives the page, and the IPC channels behind it.
import type { CvAsk, CvSwitches } from "./cv-ask.ts";
import type { AnswerEdit, SavedAnswer } from "./answers.ts";
import type { ListedApplication } from "./applications.ts";
import type { Bounds, Look, PageAsk, PageFindEvent, TabState } from "./browser.ts";
import type { KeyPress } from "./chords.ts";
import type { Preferences } from "@applycalm/core/preferences";
import type { PrintableCv } from "@applycalm/resume-engine/print";
import type { SheetInput } from "./cv-sheet.ts";
import type { CvEditInput, CvRow, CvTemplateInput, CvToEdit } from "./cvs.ts";
import type { ErrorsSeen } from "./errors.ts";
import type { CvFileRow, DroppedFile } from "./import.ts";
import type { FindResult, ImportSave, SaveResult } from "./import-review.ts";
import type {
  BrowserActivity,
  CvApproval,
  CvChoice,
  HeldSend,
  JobActivity,
  JobView,
  OpenEmailResult,
  QuestionAnswer,
  AgentMessage,
  AgentPick,
  SaveTabJobResult,
  SearchLink,
  SiteAnswer,
  StartJobResult,
} from "./job.ts";
import type { QueuedEdit, QueuedMessage } from "./job-queued.ts";
import type { ShownAgent } from "./shown-agent.ts";
import type {
  DocumentAsk,
  FormPictureAsk,
  PictureAsk,
  PicturedMessage,
  PicturedAnswer,
  PicturesAnswer,
} from "./job-pictures.ts";
import type {
  CertificationInput,
  ContactInput,
  SetupFacts,
  EntryInput,
  JobInput,
  JobWorkInput,
  Profile,
  StudyInput,
} from "./profile.ts";
import type { KeptRecord, Move } from "./record.ts";
import type { CliProvider } from "@applycalm/harness-bridge/cli/provider";
import type {
  CliCatalog,
  CliRead,
  CodexAccountAdd,
  CodexAccountAdded,
  CodexAccountRef,
  CodexAccountColour,
  CodexAccountDetails,
  CodexAccountRename,
  LoadedSettings,
  OpenCodeRead,
  OpenCodeModels,
  PiModels,
  Settings,
  SettingsChange,
} from "./settings.ts";
import type {
  ProviderId,
  ProviderInstallResult,
  ProviderSignIn,
  ProviderSignInPage,
  ProviderSignInResult,
  ProviderSignOutResult,
  ProvidersOverview,
  ReturnScan,
} from "./providers.ts";
import type {
  CodexBinaryChoice,
  CodexOverview,
  CodexSignInLinkResult,
  CodexSignInPage,
  CodexSignInResult,
  CodexSignOutResult,
  CodexStatus,
  ConfirmedSite,
  ExportResult,
} from "./settings-info.ts";
import type {
  MoveSearch,
  PutInSearch,
  RenameSearch,
  SavedSearch,
  SearchAgentPick,
} from "./searches.ts";
import type { PinInput, SettleInput, SnoozeInput, ThreadState } from "./threads.ts";
import type { BackupChoice } from "./backup.ts";

export const CHANNELS = {
  getSettings: "settings:get",
  changeSettings: "settings:change",
  getCodexStatus: "settings:codex-status",
  getCodexOverview: "settings:codex-overview",
  getCodexDefaultHolder: "settings:codex-default-holder",
  chooseCodexBinary: "settings:choose-codex-binary",
  getPiModels: "settings:pi-models",
  getOpenCodeModels: "settings:opencode-models",
  getCliProviders: "settings:cli-providers",
  getCliModels: "settings:cli-models",
  getProviders: "settings:providers",
  installProvider: "settings:provider-install",
  cancelProviderInstall: "settings:provider-install-cancel",
  openProviderGuide: "settings:provider-guide",
  openDataControls: "settings:data-controls",
  signInProvider: "settings:provider-sign-in",
  cancelProviderSignIn: "settings:provider-sign-in-cancel",
  providerSignInPage: "settings:provider-sign-in-page",
  openProviderSignIn: "settings:provider-sign-in-open",
  copyProviderSignInLink: "settings:provider-sign-in-copy",
  signOutProvider: "settings:provider-sign-out",
  signOutCodex: "settings:codex-sign-out",
  signInCodex: "settings:codex-sign-in",
  signInCodexKey: "settings:codex-sign-in-key",
  cancelCodexSignIn: "settings:codex-sign-in-cancel",
  codexSignInPage: "settings:codex-sign-in-page",
  openCodexSignIn: "settings:codex-sign-in-open",
  copyCodexSignInLink: "settings:codex-sign-in-copy",
  addCodexAccount: "settings:codex-account-add",
  renameCodexAccount: "settings:codex-account-rename",
  colourCodexAccount: "settings:codex-account-colour",
  showCodexDetails: "settings:codex-account-details",
  removeCodexAccount: "settings:codex-account-remove",
  chooseCodexAccount: "settings:codex-account-choose",
  chooseCodexHome: "settings:codex-account-home",
  listConfirmedSites: "settings:confirmed-sites",
  revokeConfirmedSite: "settings:revoke-site",
  copyDiagnostics: "settings:copy-diagnostics",
  exportWorkspace: "settings:export-workspace",
  chooseBackup: "settings:choose-backup",
  restoreBackup: "settings:restore-backup",
  openPage: "browser:open",
  openSearchLink: "browser:open-search-link",
  placeBrowser: "browser:place",
  goBack: "browser:back",
  goForward: "browser:forward",
  reload: "browser:reload",
  showTab: "browser:show-tab",
  closeTab: "browser:close-tab",
  setTabLook: "browser:set-look",
  pictureTab: "browser:picture",
  reviewForm: "browser:review-form",
  findOnPage: "browser:find",
  stopFind: "browser:stop-find",
  pageFind: "browser:find-event",
  focusPage: "browser:focus-page",
  pageKey: "browser:page-key",
  tabState: "browser:state",
  getTabState: "browser:get-state",
  getProfile: "profile:get",
  saveContact: "profile:save-contact",
  savePreferences: "profile:save-preferences",
  saveSetupFacts: "profile:save-setup-facts",
  saveJob: "profile:save-job",
  saveEntry: "profile:save-entry",
  saveJobWork: "profile:save-job-work",
  saveStudy: "profile:save-study",
  saveCertification: "profile:save-certification",
  removeFromProfile: "profile:remove",
  startCvImport: "import:start",
  chooseCvFiles: "import:choose",
  addCvFiles: "import:add",
  removeCvFile: "import:remove",
  findCvEntries: "import:find",
  confirmCodexProvider: "import:provider",
  stopCvImport: "import:stop",
  saveCvImport: "import:save",
  listCvs: "cvs:list",
  cvToEdit: "cvs:edit",
  saveCv: "cvs:save",
  chooseCvTemplate: "cvs:template",
  removeCv: "cvs:remove",
  cvSheet: "cvs:sheet",
  listApplications: "applications:list",
  searchApplications: "applications:search",
  listThreadStates: "applications:thread-states",
  setPinned: "applications:pin",
  setSnoozed: "applications:snooze",
  setSettled: "applications:settle",
  deleteApplication: "applications:delete",
  listSearches: "searches:list",
  addSearch: "searches:add",
  renameSearch: "searches:rename",
  moveSearch: "searches:move",
  removeSearch: "searches:remove",
  putInSearch: "searches:put",
  pickSearchAgent: "searches:agent",
  dropSearchAgent: "searches:agent-drop",
  searchesChanged: "searches:changed",
  startJob: "job:start",
  saveTabJob: "job:save-tab",
  getJob: "job:get",
  getJobActivity: "job:activity",
  getBrowserActivity: "browser:activity",
  stopJob: "job:stop",
  tryJobAgain: "job:try-again",
  confirmJobProvider: "job:provider",
  pickJobAgent: "job:agent",
  answerSite: "job:answer-site",
  chooseCv: "job:choose-cv",
  skipJob: "job:skip",
  approveCv: "job:approve-cv",
  askCvChanges: "job:ask-cv-changes",
  keepCvSwitches: "job:keep-cv-switches",
  takeControl: "job:take-control",
  handBack: "job:hand-back",
  sendHeldForm: "job:send-held-form",
  answerQuestion: "job:answer-question",
  answerQuestionPictures: "job:answer-question-pictures",
  sendJobMessage: "job:message",
  sendJobPictures: "job:message-pictures",
  editJobMessage: "job:message-edit",
  removeJobMessage: "job:message-remove",
  steerJobMessage: "job:message-steer",
  jobDocument: "job:document",
  jobPicture: "job:picture",
  formPicture: "job:form-picture",
  moveApplication: "applications:move",
  getRecord: "applications:record",
  checkPosting: "applications:check-posting",
  savedCv: "applications:saved-cv",
  showCvFile: "applications:show-cv-file",
  savedCvPdf: "applications:saved-cv-pdf",
  openEmailDraft: "job:open-email-draft",
  listSavedAnswers: "answers:list",
  editSavedAnswer: "answers:edit",
  removeSavedAnswer: "answers:remove",
  jobChanged: "job:changed",
  openApplication: "job:open",
  getErrors: "errors:get",
  dismissErrors: "errors:dismiss",
  showErrorLog: "errors:show-log",
  errorsChanged: "errors:changed",
} satisfies Record<string, string>;

export interface ApplyCalmBridge {
  /** The settings in use, and where a settings file the app could not read was set aside. */
  readonly getSettings: () => Promise<LoadedSettings>;
  /** Saves one change and answers with the settings as saved. */
  readonly changeSettings: (change: SettingsChange) => Promise<Settings>;
  /** Opens what the person typed in the tab, or answers false when it is not an address. */
  readonly openPage: (typed: string) => Promise<boolean>;
  readonly openSearchLink: (ask: SearchLink) => Promise<boolean>;
  /** Shows the tab at the browser pane's bounds, or hides it at null. */
  readonly placeBrowser: (bounds: Bounds | null) => Promise<void>;
  readonly goBack: () => Promise<void>;
  readonly goForward: () => Promise<void>;
  readonly reload: () => Promise<void>;
  /** Shows the tab at this place in the strip. */
  readonly showTab: (index: number) => Promise<void>;
  /** Closes the tab with this id, one a page opened, and does nothing when it is gone. */
  readonly closeTab: (id: number) => Promise<void>;
  /** Sets the look of the tab on show: the app's own appearance, Light or Dark. */
  readonly setTabLook: (look: Look) => Promise<void>;
  /**
   * A picture of the page on show as it is drawn now, a PNG in base64, or undefined when the tab
   * has none, or showed another page as it was taken. It may show what the person typed, so it
   * stays in the page's memory, and only until the live page is back over it.
   */
  readonly pictureTab: () => Promise<string | undefined>;
  /**
   * Shows the first tab, the form the agent filled for `application`, and moves the keys into its
   * page. Gives false, and shows nothing, when that tab holds no page of `application` now.
   */
  readonly reviewForm: (application: string) => Promise<boolean>;
  /** Looks for words on the page on show, or takes the marks off it when it is given none. */
  readonly findOnPage: (ask: PageAsk) => Promise<void>;
  /**
   * Ends find on page. Gives true when the page has the keys again, as the shortcut that opened
   * the bar was pressed there.
   */
  readonly stopFind: (toPage: boolean) => Promise<boolean>;
  /** Calls `listener` with what the find bar hears, and returns the way to stop. */
  readonly onPageFind: (listener: (event: PageFindEvent) => void) => () => void;
  /** Moves the keys into the page on show. Gives false when the browser shows none. */
  readonly focusPage: () => Promise<boolean>;
  /** Calls `listener` with each shortcut of the app's pressed in the page, until stopped. */
  readonly onPageKey: (listener: (press: KeyPress) => void) => () => void;
  /** Calls `listener` with each change of the tab, and returns the way to stop. */
  readonly onTabState: (listener: (state: TabState) => void) => () => void;
  /** The tab's state now, or undefined before its first page. */
  readonly getTabState: () => Promise<TabState | undefined>;
  /** My profile as saved, empty before the person saves anything. */
  readonly getProfile: () => Promise<Profile>;
  /** Saves the contact facts and answers with the profile as saved. */
  readonly saveContact: (input: ContactInput) => Promise<Profile>;
  /** Saves what the person looks for. Fails before their contact facts are saved. */
  readonly savePreferences: (input: Preferences) => Promise<Profile>;
  /** Saves the facts the set-up's Preferences show, and leaves the profile's others as they are. */
  readonly saveSetupFacts: (input: SetupFacts) => Promise<Profile>;
  /** Adds or changes a job and answers with its id. */
  readonly saveJob: (input: JobInput) => Promise<string>;
  /** Adds or changes an entry and answers with the profile as saved. */
  readonly saveEntry: (input: EntryInput) => Promise<Profile>;
  /** Changes the lines and skills kept on a job itself and answers with the profile as saved. */
  readonly saveJobWork: (input: JobWorkInput) => Promise<Profile>;
  /** Adds or changes a study and answers with the profile as saved. */
  readonly saveStudy: (input: StudyInput) => Promise<Profile>;
  /** Adds or changes a certification and answers with the profile as saved. */
  readonly saveCertification: (input: CertificationInput) => Promise<Profile>;
  /** Removes a row, with a job's entries, from the profile and its CVs. Answers with the profile. */
  readonly removeFromProfile: (id: string) => Promise<Profile>;
  /** Starts a CV import with no files, setting aside any earlier one. */
  readonly startCvImport: () => Promise<void>;
  /** Opens the system's file dialog, reads what the person chose, and answers with every file. */
  readonly chooseCvFiles: () => Promise<readonly CvFileRow[]>;
  /** Reads the files the person dropped and answers with every file of the import. */
  readonly addCvFiles: (files: readonly DroppedFile[]) => Promise<readonly CvFileRow[]>;
  /** Takes a file out of the import and answers with the files left. */
  readonly removeCvFile: (id: string) => Promise<readonly CvFileRow[]>;
  /** Runs the agent on the files the import read, and answers with what it found. */
  readonly findCvEntries: () => Promise<FindResult>;
  /** Keeps the provider the last run asked about, as the person confirmed it, and finds again. */
  readonly confirmCodexProvider: () => Promise<FindResult>;
  /** Ends the run at work. Its Find then answers that it was cancelled, with nothing kept. */
  readonly stopCvImport: () => Promise<void>;
  /** Saves what the person kept of the review. */
  readonly saveCvImport: (input: ImportSave) => Promise<SaveResult>;
  /** Every CV, the one used last first, with the entries it shows and what it prints. */
  readonly listCvs: () => Promise<readonly CvRow[]>;
  /** The CV with this id as its form opens it, or null when there is none. */
  readonly cvToEdit: (id: string) => Promise<CvToEdit | null>;
  /** Changes a saved CV. An application that has its file already keeps it. */
  readonly saveCv: (input: CvEditInput) => Promise<void>;
  /** Saves the template one CV prints in from now on. */
  readonly chooseCvTemplate: (input: CvTemplateInput) => Promise<void>;
  /** Removes the CV with this id. An application that uses it keeps it (core's remove-cv.ts). */
  readonly removeCv: (id: string) => Promise<void>;
  /** A picture of the CV's printed page at a scale, from the print template, as a data address. */
  readonly cvSheet: (input: SheetInput) => Promise<string>;
  /** Every application, the one changed last first. */
  readonly listApplications: () => Promise<readonly ListedApplication[]>;
  /** Application ids matching `query` across fields, messages, job.md, and answers.json. */
  readonly searchApplications: (query: string) => Promise<readonly string[]>;
  /** Pin, snooze, and settle states for applications. */
  readonly listThreadStates: () => Promise<readonly ThreadState[]>;
  /** Pins or unpins an application in the Applications list. */
  readonly setPinned: (input: PinInput) => Promise<void>;
  /** Snoozes an application until an ISO timestamp, or clears snooze when null. */
  readonly setSnoozed: (input: SnoozeInput) => Promise<void>;
  /** Settles an application the person is done with for now, or brings it back. */
  readonly setSettled: (input: SettleInput) => Promise<void>;
  /** Deletes an application with its runs, messages and files, and ends its turn at work. */
  readonly deleteApplication: (application: string) => Promise<void>;
  /** Every job search, in the person's order. */
  readonly listSearches: () => Promise<readonly SavedSearch[]>;
  /** Makes a job search after the others, and gives its id. */
  readonly addSearch: (name: string) => Promise<string>;
  readonly renameSearch: (input: RenameSearch) => Promise<void>;
  readonly moveSearch: (input: MoveSearch) => Promise<void>;
  /** Removes a job search. Its applications stay, in no search. */
  readonly removeSearch: (search: string) => Promise<void>;
  /** Puts an application in a job search, or in none. */
  readonly putInSearch: (input: PutInSearch) => Promise<void>;
  /**
   * Keeps the part of the agent the person picked for a job search's new applications, or answers
   * false when the picker showed an earlier one. The applications already there keep theirs.
   */
  readonly pickSearchAgent: (pick: SearchAgentPick) => Promise<boolean>;
  /** Lets a job search follow Settings' agent again. */
  readonly dropSearchAgent: (search: string) => Promise<void>;
  /** Calls `listener` when a job search is made, renamed, moved or removed, or its agent changes. */
  readonly onSearchesChanged: (listener: () => void) => () => void;
  /**
   * Starts the run of what the person sent, in a new application, with the AI the page showed. It
   * starts in the job search `search` names, if any.
   */
  readonly startJob: (
    sent: string,
    to: ShownAgent,
    search?: string | null,
  ) => Promise<StartJobResult>;
  /** Saves the shown browser tab's page as a job, in `search` if any, and starts its run. */
  readonly saveTabJob: (search?: string | null) => Promise<SaveTabJobResult>;
  /** An application and its runs, for the Workspace's feed. */
  readonly getJob: (application: string) => Promise<JobView>;
  readonly getJobActivity: (application: string) => Promise<JobActivity>;
  /** A Stop from the workspace names the turn. A pending send can be cancelled before it starts. */
  readonly stopJob: (application: string, turnId?: number) => Promise<void>;
  /** Runs the turn the application is due: its first turn again, or the one after it. */
  readonly tryJobAgain: (application: string, searchModel?: string | null) => Promise<void>;
  /** Keeps the provider the last turn asked about, as the person confirmed it, and runs again. */
  readonly confirmJobProvider: (application: string) => Promise<void>;
  /** Keeps the agent the person picked for an application, which its next turn runs with. */
  readonly pickJobAgent: (pick: AgentPick) => Promise<boolean>;
  /** Keeps the person's answer on the site card. */
  readonly answerSite: (answer: SiteAnswer) => Promise<void>;
  /** Keeps the CV the person chose on the fit card. */
  readonly chooseCv: (choice: CvChoice) => Promise<void>;
  /** The person's Skip on the fit card, which archives the application. */
  readonly skipJob: (application: string) => Promise<void>;
  /** False means the CV changed and needs another review. */
  readonly approveCv: (approval: CvApproval) => Promise<boolean>;
  /** The person's Send comments on the CV's changes. False means as it does for `approveCv`. */
  readonly askCvChanges: (ask: CvAsk) => Promise<boolean>;
  /** The changes off now, once the person sent comments that no turn has answered. */
  readonly keepCvSwitches: (switches: CvSwitches) => Promise<void>;
  readonly getBrowserActivity: () => Promise<BrowserActivity>;
  /** A late press must leave a later fill alone, even on the same job. */
  readonly takeControl: (application: string, turnId: number) => Promise<void>;
  /** The person's Hand back: the application is in progress again, and the fill goes on. */
  readonly handBack: (application: string) => Promise<void>;
  /** The person's Send it on the line of a form the guard held, which sends it once. */
  readonly sendHeldForm: (send: HeldSend) => Promise<void>;
  /** Keeps the person's answer on a question card, and goes on with the fill once none waits. */
  readonly answerQuestion: (answer: QuestionAnswer) => Promise<void>;
  /** Does so with the files attached to the answer, all or none. Gives why when they are refused. */
  readonly answerQuestionPictures: (answer: PicturedAnswer) => Promise<PicturesAnswer>;
  /**
   * Keeps what the person wrote to the agent, and runs the turn the application is due, unless one
   * works or a card waits on the person: the next turn reads it then.
   */
  readonly sendJobMessage: (message: AgentMessage) => Promise<void>;
  /**
   * Keeps a message with the pictures attached to it, all or none, and goes on as after any
   * message. Gives why when the pictures are refused.
   */
  readonly sendJobPictures: (message: PicturedMessage) => Promise<PicturesAnswer>;
  /** Changes the words of a queued message. Gives false when a turn read it first. */
  readonly editJobMessage: (edit: QueuedEdit) => Promise<boolean>;
  /** Takes back a queued message with its files. Gives false when a turn read it first. */
  readonly removeJobMessage: (of: QueuedMessage) => Promise<boolean>;
  /** Sends a queued message into the turn at work. Gives false when no turn takes words now. */
  readonly steerJobMessage: (of: QueuedMessage) => Promise<boolean>;
  /** Copy only if the text still matches the preview the person read. */
  readonly jobDocument: (ask: DocumentAsk) => Promise<string | null>;
  /** One picture of an application's feed, as an address the page draws, or null when it is gone. */
  readonly jobPicture: (ask: PictureAsk) => Promise<string | null>;
  /** The picture of the form as it was handed over as ready, as an address the page draws, or null. */
  readonly formPicture: (ask: FormPictureAsk) => Promise<string | null>;
  /**
   * The person's Mark as applied or "Move to". A move out of work stops the agent's turn first,
   * so its end cannot change the status the person chose. A superseded move or a failure reported
   * by main gives false. Archive from a row rejects on failure so the menu can name the job.
   */
  readonly moveApplication: (move: Move) => Promise<boolean>;
  /** The record of an application, which the Applications page shows beside its row. */
  readonly getRecord: (application: string) => Promise<KeptRecord>;
  /**
   * Asks whether the posting of an application the person opened is still open (ARCHITECTURE
   * §6.3). When it closed, the main process tells the page as it tells of a changed feed.
   */
  readonly checkPosting: (application: string) => Promise<void>;
  /** The CV application `application` sent, as Approve CV printed it. */
  readonly savedCv: (application: string) => Promise<PrintableCv>;
  /** Reveals application `application`'s saved resume.pdf in the system file manager. */
  readonly showCvFile: (application: string) => Promise<void>;
  /** The bytes of application `application`'s saved resume.pdf, for the page's PDF viewer. */
  readonly savedCvPdf: (application: string) => Promise<Uint8Array>;
  /** Opens application `application`'s saved email draft in the user's mail app. */
  readonly openEmailDraft: (application: string) => Promise<OpenEmailResult>;
  /** Detected Codex CLI version status. */
  readonly getCodexStatus: () => Promise<CodexStatus>;
  /** A live check of Codex in `account`'s home, or the person's own when null: sign-in and models. */
  readonly getCodexOverview: (account: CodexAccountRef) => Promise<CodexOverview>;
  /** The account ApplyCalm made whose folder holds the default Codex folder, or null. */
  readonly getCodexDefaultHolder: () => Promise<string | null>;
  /** Opens a file picker to select a custom Codex executable path. */
  readonly chooseCodexBinary: () => Promise<CodexBinaryChoice>;
  /** A refresh retires the last model list even when Pi has been removed. */
  readonly getPiModels: (mode?: "refresh") => Promise<PiModels>;
  readonly getOpenCodeModels: (request: OpenCodeRead) => Promise<OpenCodeModels>;
  /** The providers with a command line tool of their own that are on this computer. */
  readonly getCliProviders: () => Promise<readonly CliProvider[]>;
  readonly getCliModels: (request: CliRead) => Promise<CliCatalog>;
  /** Return scans cover Pi or the other five tools. Codex accounts use manual Refresh. */
  readonly getProviders: (only?: ReturnScan) => Promise<ProvidersOverview>;
  /** Runs the vendor's own install script for provider `id`, then finds its tool again. */
  readonly installProvider: (id: ProviderId) => Promise<ProviderInstallResult>;
  /** Ends provider `id`'s install, whose Install then answers cancelled. Nothing when none runs. */
  readonly cancelProviderInstall: (id: ProviderId) => Promise<void>;
  /** Opens the vendor's install guide for provider `id` in the person's browser. */
  readonly openProviderGuide: (id: ProviderId) => Promise<void>;
  /** Opens ChatGPT's data controls, where training on what Codex sends is turned off. */
  readonly openDataControls: () => Promise<void>;
  /** Runs the vendor's own sign-in for a provider, and answers once the tool has the account. */
  readonly signInProvider: (request: ProviderSignIn) => Promise<ProviderSignInResult>;
  /** Ends the provider's running sign-in, which then answers cancelled. Nothing when none runs. */
  readonly cancelProviderSignIn: (provider: CliProvider) => Promise<void>;
  /** Hears where a running sign-in stands: the site it opened and the code to type there. */
  readonly onProviderSignInPage: (listener: (page: ProviderSignInPage) => void) => () => void;
  readonly openProviderSignIn: (provider: CliProvider) => Promise<CodexSignInLinkResult>;
  readonly copyProviderSignInLink: (provider: CliProvider) => Promise<CodexSignInLinkResult>;
  /** Runs the vendor's own sign-out, which waits for no work: a working tool answers busy. */
  readonly signOutProvider: (provider: CliProvider) => Promise<ProviderSignOutResult>;
  /** Starts Codex's own sign-in in `account`'s home, in the person's browser, and waits for it. */
  readonly signInCodex: (
    account: CodexAccountRef,
    defaultId?: string,
  ) => Promise<CodexSignInResult>;
  readonly signOutCodex: (
    account: CodexAccountRef,
    defaultId?: string,
  ) => Promise<CodexSignOutResult>;
  /** Codex keeps the key in the selected account's home. */
  readonly signInCodexKey: (
    account: CodexAccountRef,
    apiKey: string,
    defaultId?: string,
  ) => Promise<CodexSignInResult>;
  /** Cancels an active Codex sign-in flow. */
  readonly cancelCodexSignIn: () => Promise<void>;
  /** Reports whether the browser opened the page and when the link expires. */
  readonly onCodexSignInPage: (listener: (page: CodexSignInPage) => void) => () => void;
  /** Opens the sign-in's page in the person's browser again. */
  readonly openCodexSignIn: () => Promise<CodexSignInLinkResult>;
  /** Copies the link to the sign-in's page, for the person to open it in a browser of their own. */
  readonly copyCodexSignInLink: () => Promise<CodexSignInLinkResult>;
  /** Adds a Codex account by name, with a home ApplyCalm makes or one the person names. */
  readonly addCodexAccount: (request: CodexAccountAdd) => Promise<CodexAccountAdded>;
  readonly renameCodexAccount: (request: CodexAccountRename) => Promise<Settings>;
  /** Gives an account, or the person's own Codex, a colour the agent's pickers show. */
  readonly colourCodexAccount: (request: CodexAccountColour) => Promise<Settings>;
  /** Lets the next checks of an account ask Codex for its email and plan, or stops them. */
  readonly showCodexDetails: (request: CodexAccountDetails) => Promise<Settings>;
  /** Removes an account, and the home and sign-in ApplyCalm made for it. */
  readonly removeCodexAccount: (id: string) => Promise<Settings | "busy">;
  /** Makes runs use `account`, or the person's own Codex when null. */
  readonly chooseCodexAccount: (account: CodexAccountRef) => Promise<Settings>;
  /** Opens a folder picker for a Codex home the person already has. */
  readonly chooseCodexHome: () => Promise<CodexBinaryChoice>;
  /** Employer domains confirmed across applications, newest first. */
  readonly listConfirmedSites: () => Promise<readonly ConfirmedSite[]>;
  /** Revokes one confirmed domain by its id. */
  readonly revokeConfirmedSite: (id: string) => Promise<void>;
  /** Copies non-personal diagnostics to the clipboard and returns the copied text. */
  readonly copyDiagnostics: () => Promise<string>;
  /** Prompts for a folder and exports a backup copy of the workspace into it. */
  readonly exportWorkspace: () => Promise<ExportResult>;
  /** Prompts for a folder an export made, and tells what it holds. Nothing changes yet. */
  readonly chooseBackup: () => Promise<BackupChoice>;
  /** Uses the copy chosen last: the app closes and starts again on it. */
  readonly restoreBackup: () => Promise<void>;
  /** Every answer the person saved on a question card, the one changed last first. */
  readonly listSavedAnswers: () => Promise<readonly SavedAnswer[]>;
  /** Keeps the person's new words for a saved answer. */
  readonly editSavedAnswer: (edit: AnswerEdit) => Promise<void>;
  /** Removes a saved answer, so the agent no longer types it. */
  readonly removeSavedAnswer: (id: string) => Promise<void>;
  /** Calls `listener` with each application whose feed changed, and returns the way to stop. */
  readonly onJobChanged: (listener: (application: string) => void) => () => void;
  /** Calls `listener` with the application of a notification the person pressed. */
  readonly onOpenApplication: (listener: (application: string) => void) => () => void;
  /** The errors nothing caught since the app started or the person dismissed them, if any. */
  readonly getErrors: () => Promise<ErrorsSeen | undefined>;
  /** The person's Dismiss: the page shows none until the next error. */
  readonly dismissErrors: () => Promise<void>;
  /** The person's Show log file: the system's file manager opens its folder, with it chosen. */
  readonly showErrorLog: () => Promise<void>;
  /** Calls `listener` at each error nothing caught, and returns the way to stop. */
  readonly onErrorsChanged: (listener: () => void) => () => void;
}
