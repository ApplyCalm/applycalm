// The part of `CHANNELS` (bridge.ts) that stops an application's work or is about its helpers.
/** The page's calls that stop work on an application, and those about its helpers. */
export const JOB_STOP_CHANNELS = {
  stopJob: "job:stop",
  stopHelper: "job:stop-helper",
  askHelper: "job:ask-helper",
  answerHelper: "job:answer-helper",
} as const;
