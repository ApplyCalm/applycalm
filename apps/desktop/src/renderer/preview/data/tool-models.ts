// What Maya's tools list. She is signed in to each, and has a key for Pi and OpenCode.
import { providerOfKey } from "../../../shared/providers.ts";
import type { ToolModels } from "../../settings/providers/tool-models.ts";

const DIRECT = [
  { id: "openai/sample-large", name: "Sample large", reasoningEfforts: [] },
  { id: "openai/sample-small", name: "Sample small", reasoningEfforts: [] },
];
const retry = () => undefined;

export const TOOL_MODELS: ToolModels = {
  signIn: () => ({ said: "ready", asking: false }),
  cli: {
    viewOf: (key) => ({
      state: "models",
      models: [
        { id: `${providerOfKey(key)}/sample-large`, name: "Sample large" },
        { id: `${providerOfKey(key)}/sample-small`, name: "Sample small" },
      ],
    }),
    waiting: () => false,
    retry,
  },
  pi: { viewOf: () => ({ models: DIRECT, previous: DIRECT }), retry },
  openCode: { viewOf: () => ({ catalog: DIRECT, direct: DIRECT, previous: DIRECT }), retry },
};
