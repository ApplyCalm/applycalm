interface Steps {
  tool?: { stopReason: string; toolLog: readonly { tool: string; text?: string }[] };
  pause?: { stopReason: string; stillWaitingAfterHold: boolean; receivedAnswer: boolean };
  cancel?: { stopReason: string; toolServerSawInterrupt: boolean };
  afterCancel?: { stopReason: string; toolRan: boolean };
}

export function turnChecks(steps: Steps) {
  return {
    "the first ping reached the tool server":
      steps.tool?.toolLog.some((entry) => entry.tool === "ac_ping" && entry.text === "hello") ===
      true,
    "the tool call ended the turn": steps.tool?.stopReason === "end_turn",
    "the paused call was still waiting after the hold": steps.pause?.stillWaitingAfterHold === true,
    "the model received the answer to the held question": steps.pause?.receivedAnswer === true,
    "the answered call ended the turn": steps.pause?.stopReason === "end_turn",
    "the cancel returned cancelled": steps.cancel?.stopReason === "cancelled",
    "the tool server saw the cancel": steps.cancel?.toolServerSawInterrupt === true,
    "the session worked after the cancel": steps.afterCancel?.toolRan === true,
    "the turn after cancellation ended normally": steps.afterCancel?.stopReason === "end_turn",
  };
}
