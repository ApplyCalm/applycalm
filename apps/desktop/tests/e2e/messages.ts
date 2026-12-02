// The words a person reads, from the app's own message files, so a journey runs in each language
// (ENGINEERING §2.3) without a second copy of them in the test.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const locales = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "locales");

/** The message at a key such as `entry.save`, with each `{{name}}` filled from `values`. */
export type Say = (key: string, values?: Readonly<Record<string, string>>) => string;

export function messagesOf(language: "en" | "ar"): Say {
  const file: unknown = JSON.parse(readFileSync(join(locales, language, "app.json"), "utf8"));
  return (key, values = {}) => {
    let node = file;
    for (const part of key.split(".")) {
      if (typeof node !== "object" || node === null || !(part in node))
        throw new Error(`No message ${key} in ${language}`);
      node = Reflect.get(node, part);
    }
    if (typeof node !== "string") throw new Error(`The message ${key} is not text`);
    return node.replaceAll(/\{\{(\w+)\}\}/g, (_, name: string) => values[name] ?? `{{${name}}}`);
  };
}
