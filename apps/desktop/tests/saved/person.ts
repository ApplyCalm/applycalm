// What the person does on a form while it is scored: the presses the guard gives to them alone,
// such as Apply, Create Account, or a step's button whose page sends its form.
import { personActs } from "@applycalm/browser-engine/agent-press";
import type { PageReader } from "@applycalm/browser-engine/snapshot";
import { Schema } from "effect";
import type { WebContents } from "electron";

const Person = Schema.Struct({
  /** The buttons pressed in turn before the agent starts, for the form to show. */
  opens: Schema.Array(Schema.String),
  /** The buttons pressed in turn where the agent cannot go on: it has none, or its press waits. */
  presses: Schema.Array(Schema.String),
  /** Whether one entry is added to each part of the form with an Add button. */
  adds: Schema.Boolean,
  /** Whether the form marks nothing it requires, so every question of it is answered. */
  unmarked: Schema.Boolean,
  /** The labels of the questions the run leaves to the person. */
  theirs: Schema.Array(Schema.String),
});
export type Person = typeof Person.Type;

export const parsePerson = Schema.decodeUnknownSync(Schema.fromJsonString(Person));

export type PersonPress = (name: string) => Promise<void>;

/** Gives the person's press of the first button of a name that `page` or a frame of it shows. */
export const personPressIn =
  (page: WebContents, reader: PageReader): PersonPress =>
  (name) => {
    // The tab knows a person by their mouse, which this press is not.
    personActs(page);
    return pressFirst(reader, name);
  };

async function pressFirst(reader: PageReader, name: string): Promise<void> {
  const pressed = await reader.inRead(async (tab) => {
    for (const frame of tab.frames()) {
      const button = frame
        .getByRole("button", { name, exact: true })
        .filter({ visible: true })
        .first();
      if ((await button.count()) === 0) continue;
      await button.click();
      // A step can be a page of its own, which the agent reads once it stands.
      await frame.waitForLoadState("networkidle");
      return true;
    }
    return false;
  });
  if (pressed !== true) throw new Error(`The page shows no button named ${name}`);
}
