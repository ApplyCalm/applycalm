// What a fill turn's tools take of the app, for a test that reads no page: only the read of the
// form's fields is a real step, and anything else the turn asks for fails the test.
import type { TurnTools } from "../../src/main/job-run.ts";

const unused = (): never => {
  throw new Error("The test's fill turn reaches no tab.");
};

/** Tools whose tab is the agent's, and whose form shows what `fields` reads. */
export const fillTools = (fields: TurnTools["fields"]): TurnTools => ({
  run: 1,
  cwd: "",
  fields,
  browser: () =>
    Promise.resolve({ handsOver: true, snapshot: unused, navigate: unused, act: unused }),
  steps: () => ({ act: unused, read: unused, move: unused, withdraw: () => undefined }),
  drive: () => ({
    agentActs: unused,
    agentMay: () => undefined,
    toPerson: () => undefined,
    taken: new AbortController().signal,
    isPersons: () => false,
    stop: () => undefined,
    refused: unused,
  }),
  helpers: unused,
  page: unused,
  threads: undefined,
  looked: () => false,
});
