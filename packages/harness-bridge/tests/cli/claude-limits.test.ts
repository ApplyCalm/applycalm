// What Claude Code's lines say of the person's usage limit, in the shapes T3 Code's adapter reads.
import assert from "node:assert/strict";
import { test } from "node:test";
import { claudeReader } from "../../src/cli/claude.ts";

const RESETS = 1_800_000_000;
const AT = "2027-01-15T08:00:00.000Z";
const LATER = RESETS + 86_400;
const limit = (info: object) => ({ type: "rate_limit_event", rate_limit_info: info });
const five = { rateLimitType: "five_hour", utilization: 0.4, resetsAt: RESETS };
const full = { ...five, status: "rejected", utilization: 1 };
const reply = (text: string, more: object = {}) => ({
  type: "assistant",
  message: { role: "assistant", content: [{ type: "text", text }] },
  ...more,
});
const ends = (more: object = {}) => ({
  type: "result",
  subtype: "success",
  is_error: true,
  ...more,
});

/** What a turn that works hears of `lines`. */
const heard = (...lines: readonly object[]) => {
  const read = claudeReader(false);
  return lines.flatMap((line) => read(JSON.stringify(line)));
};
const failed = (said: string | undefined, resetsAt?: string) => ({
  kind: "failed",
  step: "prompt",
  limit: {
    ...(said === undefined ? {} : { said }),
    ...(resetsAt === undefined ? {} : { resetsAt }),
  },
});

const window = (minutes: number, usedPercent: number) => ({
  kind: "limits",
  windows: [{ minutes, usedPercent, resetsAt: AT }],
});

void test("a turn hears how much of each limit is used, and none it cannot name", () => {
  assert.deepEqual(heard(limit({ ...five, status: "allowed" })), [window(300, 40)]);
  const week = { ...five, rateLimitType: "seven_day", status: "allowed_warning" };
  assert.deepEqual(heard(limit(week)), [window(10080, 40)]);
  const { utilization: _, ...unsaid } = full;
  assert.deepEqual(heard(limit(unsaid)), [window(300, 100)]);
  for (const none of [
    { ...unsaid, status: "allowed" },
    { ...five, status: "allowed", rateLimitType: "seven_day_overage_included" },
    { other: true },
  ])
    assert.deepEqual(heard(limit(none)), []);
});

void test("a turn that ends at a limit says so in Claude Code's words, with the reset it told of", () => {
  const words = "You've hit your session limit · resets 3pm";
  const refused = reply(words, { error: "rate_limit" });
  const [, ...rest] = heard(limit(full), refused, ends({ api_error_status: 429 }));
  assert.deepEqual(rest, [failed(words, AT)]);
  // The reply can hold the limit itself, and the last line can miss that the turn failed.
  const inside = { api_error_params: { rate_limit_info: full } };
  const own = reply(words, { error: "rate_limit", ...inside });
  assert.deepEqual(heard(own, ends({ is_error: false })), [window(300, 100), failed(words, AT)]);
  assert.deepEqual(heard(ends({ api_error_status: 429, result: words })), [failed(words)]);
});

void test("with two limits reached the later reset counts, and with one unknown none does", () => {
  const week = { ...full, rateLimitType: "seven_day", resetsAt: LATER };
  const both = heard(limit(week), limit(full), ends()).at(-1);
  assert.deepEqual(both, failed(undefined, "2027-01-16T08:00:00.000Z"));
  const unknown = heard(limit({ ...week, resetsAt: null }), limit(full), ends()).at(-1);
  assert.deepEqual(unknown, failed(undefined));
});

void test("a limit the turn went on past, or that no longer holds, is not why it failed", () => {
  const plain = { kind: "failed", step: "prompt", limit: undefined };
  for (const past of [
    { ...full, isUsingOverage: true },
    { ...full, overageStatus: "allowed_warning" },
    { ...full, overageInUse: true },
  ]) {
    const [told, end] = heard(limit(past), ends());
    // The person pays for more, so what is told of the full limit says that work goes on.
    assert.deepEqual(told, {
      kind: "limits",
      windows: [{ minutes: 300, usedPercent: 100, resetsAt: AT, goesOn: true }],
    });
    assert.deepEqual(end, plain);
  }
  const again = limit({ ...full, status: "allowed", utilization: 0 });
  assert.deepEqual(heard(limit(full), again, ends()).at(-1), plain);
  assert.deepEqual(heard(limit(full), ends({ terminal_reason: "max_turns" })).at(-1), plain);
  assert.deepEqual(heard(limit(full), ends({ api_error_status: 500 })).at(-1), plain);
  const done = heard(reply("Busy", { error: "rate_limit" }), reply("Filled"), {
    ...ends(),
    is_error: false,
  });
  assert.deepEqual(done, [{ kind: "said", words: "Filled" }, { kind: "ended" }]);
});
