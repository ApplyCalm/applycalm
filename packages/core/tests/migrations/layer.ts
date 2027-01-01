import { join } from "node:path";
import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node";
import { Layer } from "effect";
import { DATABASE_FILE } from "../../src/storage.ts";

export const layerOf = (
  folder: string,
  migrations: Parameters<typeof SqliteMigrator.fromRecord>[0],
) =>
  SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(migrations) }).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: join(folder, DATABASE_FILE) })),
  );
