// The requests a scripted Codex makes before it acts, in the shapes of Codex's own protocol, for
// the end-to-end tests of their cards (approvals.e2e.ts). Made-up data only (AGENTS.md, rule 8).
import type { FakeAsk } from "@applycalm/harness-bridge/fake-asks";

const TURN = { threadId: "thread", turnId: "turn", startedAtMs: 0 };
const PROJECT = "/Users/made-up/letters";

const command = (itemId: string, words: string, more: object = {}): FakeAsk => ({
  method: "item/commandExecution/requestApproval",
  params: { ...TURN, itemId, command: words, cwd: PROJECT, ...more },
});

/** A command with a character that turns the end of a file's name round, and more it wants. */
export const COMMAND = command("command", "python3 tidy.py --keep 'letter\u202Efdp.sh'", {
  reason: "The letters need one name each before I read them.",
  additionalPermissions: {
    network: { enabled: true },
    fileSystem: { read: null, write: ["/tmp/letters"], entries: [] },
  },
});

/** A command too long for a card at first, whose end does more than its start says. */
export const LONG_WORDS = `echo ${"tidy letters and ".repeat(800)}; rm -r ${PROJECT}/old`;
export const LONG_COMMAND = command("long", LONG_WORDS);

export const FILES: FakeAsk = {
  method: "item/fileChange/requestApproval",
  params: { ...TURN, itemId: "files", reason: null, grantRoot: null },
  starts: {
    type: "fileChange",
    id: "files",
    status: "inProgress",
    changes: [
      { path: `${PROJECT}/index.md`, kind: { type: "add" }, diff: "final.md\nold.md\n" },
      {
        path: `${PROJECT}/draft.md`,
        kind: { type: "update", move_path: `${PROJECT}/final.md` },
        diff: `@@ -1,2 +1,2 @@\n-Dear reader,\n+Dear made-up reader,\n Thank you.\n\n\nMoved to: ${PROJECT}/final.md`,
      },
      { path: `${PROJECT}/old.md`, kind: { type: "delete" }, diff: "An old letter\n" },
    ],
  },
};

export const PERMISSIONS: FakeAsk = {
  method: "item/permissions/requestApproval",
  params: {
    ...TURN,
    itemId: "permissions",
    environmentId: null,
    cwd: PROJECT,
    reason: "The letters link to notes in another folder.",
    permissions: {
      network: { enabled: true },
      fileSystem: { read: ["/Users/made-up/notes"], write: null, entries: [] },
    },
  },
};

export const SERVER: FakeAsk = {
  method: "mcpServer/elicitation/request",
  params: {
    threadId: "thread",
    turnId: "turn",
    serverName: "made-up-notes",
    environmentId: null,
    mode: "form",
    _meta: { codex_approval_kind: "mcp_tool_call", tool_params: { note: 7 } },
    message: 'Allow the made-up-notes MCP server to run tool "delete_note"?',
    requestedSchema: {
      type: "object",
      properties: { from: { type: "string", default: "archive" } },
    },
  },
};

export const QUESTIONS: FakeAsk = {
  method: "item/tool/requestUserInput",
  params: {
    ...TURN,
    itemId: "questions",
    isBlocking: true,
    autoResolutionMs: null,
    questions: [
      {
        id: "tone",
        header: "Tone",
        question: "Which tone should the letters keep?",
        isOther: true,
        isSecret: false,
        options: [
          { label: "Warm", description: "Closer to how you wrote the first one" },
          { label: "Plain", description: "Short sentences and no asides" },
        ],
      },
      {
        // Every object has something by this name, so the page must not look the answer up by it.
        id: "constructor",
        header: "Archive",
        question: "What is the made-up archive called?",
        isOther: false,
        isSecret: false,
        options: null,
      },
    ],
  },
};
