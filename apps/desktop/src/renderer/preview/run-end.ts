// The reasons a run ended early, as the feed words them.

/**
 * Why a run ended early: Codex would not run or stopped, or the person pressed Stop.
 * "modelNotListed": the person's Codex is set to a model outside its own list, which a locked turn
 * needs. "codexError": Codex ended the turn with an error and said why. "noCv": the
 * person has no CV, so no turn could propose one. "cvHere": they had none then and have one now. "tookControl": the person took the browser from
 * the agent while it filled the form. "otherApplication": the person set the agent to work on
 * another application, as one is worked on at a time. "notPublic": the tools ended the turn at a page
 * off the public web, or on a site ApplyCalm could not check. "tabCrashed": the page the agent
 * worked on crashed. "noPage": the search for a job named in
 * words ended with no page a result listed. "noResults": its searches listed no page at all.
 * "piPictures": a model Pi ran could not read the pictures. "sentForm": the person's Send it on a
 * held form stopped a job link's turn. "forced": the agent did not answer Stop, so ApplyCalm ended
 * its program. "excludedCvLeftWork": a CV kept an excluded entry, and the
 * application has left work, so nothing waits on its fix. "askedNothing": the agent ended its turn
 * with no card, no page and no word on what the person does next.
 */
export type RunEnd =
  | "usageLimit"
  | "piPictures"
  | "sentForm"
  | "forced"
  | "excludedCvLeftWork"
  | "tinyfishKey"
  | "openCodeSearch"
  | "providerChanged"
  | "openCodeCleanup"
  | "piFailed"
  | "piEffort"
  | "piLink"
  | "piStopped"
  | "searchEnded"
  | "openCodeFailed"
  | "cliFailed"
  | "cliMissing"
  | "cliSignedOut"
  | "cliLink"
  | "cliStopped"
  | "cliEffort"
  | "openCodeEffort"
  | "codexMissing"
  | "codexVersion"
  | "signedOut"
  | "signInLocked"
  | "serverName"
  | "homeChanged"
  | "folderUnusable"
  | "accountFolderChanged"
  | "accountRemoved"
  | "modelNotListed"
  | "picturesUnsupported"
  | "stopped"
  | "cutOff"
  | "wentOn"
  | "notStarted"
  | "askedNothing"
  | "codexError"
  | "byPerson"
  | "noCv"
  | "cvHere"
  | "excludedCv"
  | "excludedCvCard"
  | "savedCvGone"
  | "tookControl"
  | "otherApplication"
  | "notPublic"
  | "notPublicQuestion"
  | "notPublicSaved"
  | "tabCrashed"
  | "noPage"
  | "noResults"
  | "laterBuild";
