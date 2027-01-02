// A read that fails for real: a table of the running app, taken away by another connection to its
// store and put back.
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { DATABASE_FILE } from "@applycalm/core/storage";

/** Takes `table` away from the app on `userData`, and gives what puts it back. */
export function without(userData: string, table: string): () => void {
  const change = (from: string, to: string) => {
    const db = new DatabaseSync(join(userData, "workspace", DATABASE_FILE));
    try {
      db.exec(`PRAGMA busy_timeout = 5000; PRAGMA legacy_alter_table = ON;`);
      db.exec(`ALTER TABLE "${from}" RENAME TO "${to}"`);
    } finally {
      db.close();
    }
  };
  change(table, `${table}_away`);
  return () => change(`${table}_away`, table);
}
