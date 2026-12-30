// The live journey of each screen: a test that uses the screen's controls and asserts the result,
// in English and Arabic (ENGINEERING §2.3). checks/journeys.ts reads the screens from the app's
// source, and fails on one with no line here or whose test runs in one language only.

export interface Journey {
  readonly file: string;
  /** The test's title as its file writes it. */
  readonly title: string;
}

const ROWS: Journey = {
  file: "profile-rows.e2e.ts",
  title:
    "in ${language}, a person adds education and a certification, renames a job, and removes it",
};
const FILLED: Journey = {
  file: "profile-storage.e2e.ts",
  title:
    "a person fills in My profile, edits an entry, and finds it all after a restart, in ${language}",
};
const ANSWERS: Journey = {
  file: "answers-live.e2e.ts",
  title:
    "in ${language}, answers saved on question cards are found, changed and removed on Saved answers",
};
const FIRST_RUN: Journey = {
  file: "setup.e2e.ts",
  title: "a new person goes from the first page to a job link in ${language}",
};
const LIVE_SETTINGS: Journey = {
  file: "settings.e2e.ts",
  title:
    "live Settings shows the providers, saves a Codex path, and copies diagnostics in en and ar",
};

const FIND_JOBS: Journey = {
  file: "find-jobs.e2e.ts",
  title:
    "in ${language}, a person finds jobs on a page, answers, ticks two and gets two applications",
};

export const JOURNEYS: Readonly<Record<string, Journey>> = {
  workspace: {
    file: "save-job.e2e.ts",
    title:
      "in ${language}, Save this job stays disabled until a page opens, then starts a run for it",
  },
  "workspace/<id>": {
    file: "fit-card.e2e.ts",
    title:
      "in ${language}, the fit card proposes a CV after the person's yes, and its Tailor and fill, the one main action, keeps the one picked",
  },
  find: FIND_JOBS,
  "find/<id>": FIND_JOBS,
  applications: {
    file: "applications-live.e2e.ts",
    title:
      "in ${language}, with no application yet the page says what one is, and Add job starts one",
  },
  "applications/<id>": {
    file: "tracking.e2e.ts",
    title:
      "in ${language}, Mark as applied opens the record of what was sent, and Move to moves it on",
  },
  cv: {
    file: "cvs-live.e2e.ts",
    title: "in ${language}, with no CV yet the CVs page says so, and Add CV opens the import",
  },
  "cv/<id>": {
    file: "cvs-live.e2e.ts",
    title: "in ${language}, each CV opens from the list, and its entry opens in My profile",
  },
  "cv/import": {
    file: "cv-import.e2e.ts",
    title:
      "in ${language}, a CV dropped on the import fills My profile, the CVs page lists it, and a removal reaches it",
  },
  "cv/import/<id>": {
    file: "import-stays.e2e.ts",
    title:
      "in ${language} and ${appearance}, an import goes on while the person is away, and Save leads back to the application",
  },
  answers: ANSWERS,
  "answers/<id>": ANSWERS,
  "answers/<id>/remove": ANSWERS,
  profile: FILLED,
  "profile/contact": FILLED,
  "profile/preferences": {
    file: "profile-preferences.e2e.ts",
    title:
      "a person gives their job preferences and finds them after a restart (${language}, ${appearance})",
  },
  "profile/new-job": FILLED,
  "profile/new-study": ROWS,
  "profile/new-certification": ROWS,
  "profile/<id>": ROWS,
  "profile/<id>/new": FILLED,
  "profile/<id>/work": {
    file: "profile-work.e2e.ts",
    title:
      "in ${language}, a job's own lines show as its first row and are edited in their own form",
  },
  "profile/<id>/keep-out": {
    file: "profile-keep-out.e2e.ts",
    title: "in ${language}, keeping an entry out of CVs names the CV that loses it and asks first",
  },
  "profile/<id>/remove": ROWS,
  setup: FIRST_RUN,
  "setup/ai": FIRST_RUN,
  "setup/cvs": FIRST_RUN,
  "setup/preferences": FIRST_RUN,
  "settings/providers": LIVE_SETTINGS,
  "settings/general": {
    file: "workspace-read.e2e.ts",
    title: "a failed refresh after Settings keeps the feed and offers retry in ${language}",
  },
  "settings/usage": {
    file: "usage.e2e.ts",
    title: "in ${language}, what an agent used is counted for its application, priced and cleared",
  },
  "settings/shortcuts": {
    file: "app-shortcuts.e2e.ts",
    title: "a web page gives the app its shortcuts and keeps its own keys (${language})",
  },
  "settings/browser": {
    file: "settings-browser.e2e.ts",
    title:
      "in ${language}, Settings keeps the look of the browser's pages, and Remove forgets a confirmed site",
  },
  "settings/phones": {
    file: "phones.e2e.ts",
    title:
      "in ${language}, a phone pairs once the person allows it, is known after a restart, and is cut off by Remove",
  },
  "settings/outside": {
    file: "outside-settings.e2e.ts",
    title: "in ${language}, the key shows only when the person asks, and the text can be read",
  },
  "settings/data": LIVE_SETTINGS,
  "settings/advanced": {
    file: "own-setup.e2e.ts",
    title:
      "in ${language}, enabling own setup of ${tool} requires confirmation and badges runs started that way after the first turn",
  },
  "settings/about": {
    file: "app-update.e2e.ts",
    title:
      "in ${language}, a person finds, downloads and installs a newer version, and hears of each failure",
  },
};
