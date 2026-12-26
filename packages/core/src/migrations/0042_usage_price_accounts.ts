// A price is one account's, as each can have a key or an address of its own. One from before stays
// with every account that paid by it, so no cost on the Usage page changes. The table from before is
// left as it was, and nothing reads it any more.
import { Effect } from "effect";
import { SqlClient } from "effect/sql";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`
    CREATE TABLE usage_account_prices (
      provider TEXT NOT NULL,
      account TEXT,
      model TEXT NOT NULL,
      input REAL NOT NULL,
      cache_read REAL NOT NULL,
      cache_write REAL NOT NULL,
      output REAL NOT NULL
    )
  `;
  // A price nothing was counted by yet goes to the provider's own account, which is null.
  yield* sql`
    INSERT INTO usage_account_prices
    SELECT DISTINCT price.provider, used.account, price.model, price.input, price.cache_read,
      price.cache_write, price.output
    FROM usage_prices AS price LEFT JOIN usage_counts AS used
      ON used.provider = price.provider AND used.model = price.model AND used.own_key = 1
  `;
  // Two nulls are never equal to SQLite, so the index takes the empty text for the own account.
  yield* sql`
    CREATE UNIQUE INDEX usage_account_prices_of
    ON usage_account_prices (provider, COALESCE(account, ''), model)
  `;
});
