// The requests a scripted Codex makes before it acts, in the shapes of Codex's own protocol, for
// the end-to-end tests of their cards (approvals.e2e.ts). Made-up data only (AGENTS.md, rule 8).
import { join } from "node:path";
import type { FakeAsk } from "@applycalm/harness-bridge/fake-asks";

const TURN = { threadId: "thread", turnId: "turn", startedAtMs: 0 };
// On Windows a card shows no file whose path names no disk (acp/file-cards.ts).
const PROJECT =
  process.platform === "win32" ? String.raw`C:\Users\made-up\letters` : "/Users/made-up/letters";
/** The path of the file `name` in the made-up project, as a card shows it. */
export const inProject = (name: string) => join(PROJECT, name);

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

/** A command its card shows whole, whose last line is below the box it stands in. */
export const SCROLLS = command(
  "scrolls",
  [
    ...Array.from({ length: 14 }, (_, line) => `cp letter-${line + 1}.md kept/`),
    `rm -r ${PROJECT}/old`,
  ].join("\n"),
  { reason: "أريد نسخة من كل رسالة قبل أن أحذف القديم." },
);

/** The word a program at work gets, and that program. */
export const TYPES: FakeAsk = {
  ...command("terminal", "write_stdin --session-id 1 yes", { kind: "writeStdin" }),
  starts: { type: "commandExecution", id: "terminal", command: "python3 sort.py --ask" },
};

export const SITE: FakeAsk = {
  method: "item/commandExecution/requestApproval",
  params: {
    ...TURN,
    itemId: "site",
    reason: "The letters name a book I want to check.",
    networkApprovalContext: { host: "books.example.com", protocol: "https" },
  },
};

/** A command too long for a card at first, whose end does more than its start says. */
export const LONG_WORDS = `echo ${"tidy letters and ".repeat(800)}; rm -r ${PROJECT}/old`;
export const LONG_COMMAND = command("long", LONG_WORDS);
/** One that a press of Show more does not put on the card whole. */
export const ENDLESS = command("endless", `echo ${"tidy letters and ".repeat(2200)}; ls`);

export const FILES: FakeAsk = {
  method: "item/fileChange/requestApproval",
  params: { ...TURN, itemId: "files", reason: null, grantRoot: null },
  starts: {
    type: "fileChange",
    id: "files",
    status: "inProgress",
    changes: [
      { path: inProject("index.md"), kind: { type: "add" }, diff: "final.md\nold.md\n" },
      {
        path: inProject("draft.md"),
        kind: { type: "update", move_path: inProject("final.md") },
        diff: `@@ -1,2 +1,2 @@\n-Dear reader,\n+Dear made-up reader,\n Thank you.\n\n\nMoved to: ${inProject("final.md")}`,
      },
      { path: inProject("old.md"), kind: { type: "delete" }, diff: "An old letter\n" },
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

const ARABIC_QUESTION = {
  id: "language",
  header: "اللغة",
  question: "بأي لغة أكتب الرسائل؟",
  isOther: true,
  isSecret: false,
  options: [
    { label: "العربية", description: "كما كتبت الرسالة الأولى" },
    { label: "الإنجليزية", description: "إن كان القارئ لا يعرف العربية" },
  ],
};
const asks = (...questions: readonly object[]): FakeAsk => ({
  method: "item/tool/requestUserInput",
  params: { ...TURN, itemId: "asks", isBlocking: true, autoResolutionMs: null, questions },
});
export const ARABIC = asks(ARABIC_QUESTION);
/** One plain question and a secret one, which the agent may not ask for. */
export const SECRET = asks(ARABIC_QUESTION, {
  id: "key",
  header: "Key",
  question: "What is the made-up password?",
  isOther: false,
  isSecret: true,
  options: null,
});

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

/** What Claude Code asks with the person's own setup, whole, as 2.1.358 sends it. */
const claude = (name: string, input: object, more: object = {}): FakeAsk => ({
  method: "can_use_tool",
  params: {
    subtype: "can_use_tool",
    tool_name: name,
    tool_use_id: `use-${name}`,
    input,
    ...more,
  },
});
export const TONE = "Which tone should the letter have?";
export const CLAUDES = [
  claude("Bash", {
    command: "python3 tidy.py --keep letters",
    description: "Give each letter a name",
  }),
  claude("Write", {
    file_path: inProject("index.md"),
    content: "final.md\nold.md\n",
  }),
  claude("WebFetch", { url: "https://books.example.com/list?page=2", prompt: "Read the titles" }),
  claude(
    "mcp__made-up-notes__delete_note",
    { note: 7 },
    { mcp_server: { name: "made-up-notes", source: "user" } },
  ),
  claude("Skill", { skill: "tidy-letters" }, { title: "Use the skill tidy-letters" }),
  claude("AskUserQuestion", {
    questions: [
      {
        question: TONE,
        header: "Tone",
        multiSelect: true,
        options: [
          { label: "Warm", description: "As the first letter" },
          { label: "Plain", description: "Short sentences" },
        ],
      },
    ],
  }),
] as const;
