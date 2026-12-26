// The page's calls for a problem report, which line.ts gives it with its own.
import { ipcRenderer } from "electron";
import { Schema } from "effect";
import {
  PROBLEM_CHANNELS,
  type ProblemBridge,
  ProblemCheckSchema,
  ProblemOpenedSchema,
} from "../shared/problem-report.ts";

const parseDetails = Schema.decodeUnknownSync(Schema.String);
const parseCheck = Schema.decodeUnknownSync(ProblemCheckSchema);
const parseOpened = Schema.decodeUnknownSync(ProblemOpenedSchema);

export const problemBridge: ProblemBridge = {
  getProblemDetails: async () => parseDetails(await ipcRenderer.invoke(PROBLEM_CHANNELS.details)),
  checkProblem: async (draft) =>
    parseCheck(await ipcRenderer.invoke(PROBLEM_CHANNELS.check, draft)),
  openProblem: async (report) =>
    parseOpened(await ipcRenderer.invoke(PROBLEM_CHANNELS.open, report)),
  copyProblem: async (draft) => (await ipcRenderer.invoke(PROBLEM_CHANNELS.copy, draft)) === true,
};
