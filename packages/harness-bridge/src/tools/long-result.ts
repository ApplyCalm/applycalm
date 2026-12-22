// Claude Code saves a longer answer than this to a file outside the run, which the agent cannot
// open. The number is the most it takes (code.claude.com/docs/en/mcp).
export const LONG_RESULT = { "anthropic/maxResultSizeChars": 500_000 };
