// The part of `CHANNELS` (bridge.ts) that stops an application's work, or is about its helpers or
// what its agent asks before it acts.
export const JOB_STOP_CHANNELS = {
  stopJob: "job:stop",
  answerApproval: "job:answer-approval",
  getAskedQuestions: "job:asked-questions",
  pickStepMode: "job:step-mode",
  stopHelper: "job:stop-helper",
  askHelper: "job:ask-helper",
  answerHelper: "job:answer-helper",
} as const;
