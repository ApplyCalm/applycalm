// The preload script's calls that have two models tailor one CV (shared/two-models.ts).
import { ipcRenderer } from "electron";
import {
  parseCvPair,
  parseKeepCvAnswer,
  parseTwoModelsAnswer,
  TWO_MODEL_CHANNELS,
  type TwoModelCalls,
} from "../shared/two-models.ts";

export const twoModelCalls: TwoModelCalls = {
  tailorWithTwo: async (ask) =>
    parseTwoModelsAnswer(await ipcRenderer.invoke(TWO_MODEL_CHANNELS.tailorWithTwo, ask)),
  compareCvs: async (application) =>
    parseCvPair(await ipcRenderer.invoke(TWO_MODEL_CHANNELS.compareCvs, application)),
  keepCvVersion: async (ask) =>
    parseKeepCvAnswer(await ipcRenderer.invoke(TWO_MODEL_CHANNELS.keepCv, ask)),
};
