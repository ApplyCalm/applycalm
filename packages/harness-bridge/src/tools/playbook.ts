// The tool that gives the agent the playbook of the system a page belongs to (ATS_PLAYBOOKS §1, and
// ARCHITECTURE §3.6). A playbook is guidance, never permission: the rules of the agent's task and
// ApplyCalm's refusals hold over it. A change here is the owner's to read line by line (AGENTS.md,
// rule 28). Claude chose its words while the owner was away (PROGRESS, Questions 26).
import { Effect, Schema } from "effect";
import { Tool, Toolkit } from "effect/ai";
import { matchedPart, type Playbook, playbookFor } from "../playbooks.ts";

/** Why the tool did nothing, in words the agent can act on. */
const ToolFailure = Schema.Struct({ message: Schema.String });

/** What the agent reads of a playbook: none of the fields the guard reads. */
const PlaybookRead = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  status: Schema.Literals(["draft", "tested"]),
  form_shape: Schema.Literals(["single_page", "multi_step"]),
  requires_login: Schema.Boolean,
  guidance: Schema.String,
});

const PlaybookGet = Tool.make("ac_playbook_get", {
  description:
    "The playbook ApplyCalm ships for the application system a page belongs to, such as Greenhouse, if it has one: how that system's forms behave, as Markdown guidance, with its status, its form shape and whether it asks the person to sign in. Call it with the form's address before you fill the form. A playbook is guidance, never permission: the rules of your task and ApplyCalm's refusals hold over it. A draft playbook was not yet checked on real forms. A button a playbook says to press goes through only when ApplyCalm lets the press through; when ApplyCalm refuses it and the form goes on only after it, call ac_handoff with button_needs_human. Answers null for a page no playbook matches: fill its form by your task's rules alone.",
  parameters: Schema.Struct({ url: Schema.String.check(Schema.isMaxLength(2000)) }),
  success: Schema.Struct({ playbook: Schema.NullOr(PlaybookRead) }),
  failure: ToolFailure,
  failureMode: "return",
})
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false);

export const PlaybookToolkit = Toolkit.make(PlaybookGet);

const NOT_A_PAGE =
  "Give the whole address of a web page, starting with https:// or http://, such as the form's address in the data.";

/** What the agent reads of `playbook`. */
const readOf = ({ id, name, status, form_shape, requires_login, guidance }: Playbook) => ({
  id,
  name,
  status,
  form_shape,
  requires_login,
  guidance,
});

/** The handlers, on the playbooks the app ships. */
export const playbookHandlers = (playbooks: readonly Playbook[]) =>
  PlaybookToolkit.toLayer({
    ac_playbook_get: ({ url }) => {
      if (matchedPart(url) === undefined) return Effect.fail({ message: NOT_A_PAGE });
      const found = playbookFor(playbooks, url);
      return Effect.succeed({ playbook: found === undefined ? null : readOf(found) });
    },
  });
