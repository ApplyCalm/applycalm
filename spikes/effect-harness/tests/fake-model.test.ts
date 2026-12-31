import assert from "node:assert/strict";
import { test } from "node:test";
import { Schema } from "effect";
import { scriptedReplies } from "../fake-model.ts";

const tools = [{ function: { name: "applycalm_ac_ask_user" } }];
const readChunk = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      choices: Schema.Tuple([
        Schema.Struct({
          delta: Schema.Struct({
            tool_calls: Schema.Tuple([Schema.Struct({ id: Schema.String })]),
          }),
        }),
      ]),
    }),
  ),
);

function ask(model: ReturnType<typeof scriptedReplies>) {
  const question = { role: "user", content: 'CALL ac_ask_user {"question":"Which city?"}' };
  const { events } = model.respond({ tools, messages: [question] });
  const first = events.split("\n")[0];
  assert.ok(first && first.startsWith("data: "));
  return readChunk(first.slice(6)).choices[0].delta.tool_calls[0].id;
}

await test("only the result of the first question proves the model received the city", () => {
  const model = scriptedReplies();
  const id = ask(model);
  const answer = { role: "tool", tool_call_id: id, content: "Springfield" };
  model.respond({ tools, messages: [{ ...answer, role: "assistant" }] });
  model.respond({ tools, messages: [{ ...answer, tool_call_id: "unrelated" }] });
  assert.equal(model.receivedAnswer("Springfield"), false);
  model.respond({ tools, messages: [answer] });
  assert.equal(model.receivedAnswer("Springfield"), true);
});

await test("a single text block can carry the answer, but extra text changes it", () => {
  const model = scriptedReplies();
  const id = ask(model);
  const city = { type: "text", text: "Springfield" };
  const result = { role: "tool", tool_call_id: id, content: [city] };
  model.respond({
    tools,
    messages: [{ ...result, content: [city, { type: "text", text: " Heights" }] }],
  });
  assert.equal(model.receivedAnswer("Springfield"), false);
  model.respond({ tools, messages: [result] });
  assert.equal(model.receivedAnswer("Springfield"), true);
});

await test("a longer city name does not match, even if a later question gets the right answer", () => {
  const model = scriptedReplies();
  const id = ask(model);
  const result = { role: "tool", tool_call_id: id, content: "Springfield Heights" };
  model.respond({ tools, messages: [result] });
  assert.equal(model.receivedAnswer("Springfield"), false);
  const later = ask(model);
  assert.notEqual(later, id);
  model.respond({ tools, messages: [{ ...result, tool_call_id: later, content: "Springfield" }] });
  assert.equal(model.receivedAnswer("Springfield"), false);
});

await test("a later answer cannot stand in for a missing first answer", () => {
  const model = scriptedReplies();
  const first = ask(model);
  const later = ask(model);
  const answer = { role: "tool", tool_call_id: later, content: "Springfield" };
  model.respond({ tools, messages: [answer] });
  assert.equal(model.receivedAnswer("Springfield"), false);
  model.respond({ tools, messages: [{ ...answer, tool_call_id: first }] });
  assert.equal(model.receivedAnswer("Springfield"), true);
});
