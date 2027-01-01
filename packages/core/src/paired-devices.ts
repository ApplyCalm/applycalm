// The phones the person allowed to connect, each known by its public key (ARCHITECTURE §7). Only
// the desktop's own Settings adds or removes one, and a phone changes nothing here but its own name.
import { Clock, Data, Effect, Option, Schema } from "effect";
import { SqlClient, SqlSchema } from "effect/sql";

export class PhoneNotFound extends Data.TaggedError("PhoneNotFound")<{ readonly id: number }> {
  override get message(): string {
    return `Phone ${this.id} is not paired.`;
  }
}

const PairedPhone = Schema.Struct({
  id: Schema.Int,
  name: Schema.String,
  lastSeenAt: Schema.String,
});
export type PairedPhone = typeof PairedPhone.Type;

const now = Effect.map(Clock.currentTimeMillis, (time) => new Date(time).toISOString());

/** Every phone that may connect, the one seen last first. */
export const listPhones = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const list = SqlSchema.findAll({
    Request: Schema.Void,
    Result: PairedPhone,
    execute: () => sql`
      SELECT id, device_name AS name, last_seen_at AS lastSeenAt FROM paired_devices
      WHERE revoked_at IS NULL ORDER BY last_seen_at DESC, id DESC
    `,
  });
  return yield* list();
});

/** What the phone `id` is called here. */
export const nameOfPhone = (id: number) =>
  Effect.gen(function* () {
    const phone = (yield* listPhones).find((one) => one.id === id);
    return phone === undefined ? yield* new PhoneNotFound({ id }) : phone.name;
  });

/** Whether the person paired the phone `id` and did not remove it since. */
export const stillPaired = (id: number) =>
  Effect.map(listPhones, (phones) => phones.some((phone) => phone.id === id));

const KnownPhone = Schema.Struct({ id: Schema.Int, removed: Schema.BooleanFromBit });

/** The phone that holds `publicKey`, allowed or removed since, or undefined for a new one. */
export const findPhone = (publicKey: Uint8Array) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Uint8Array,
      Result: KnownPhone,
      execute: (key) => sql`
        SELECT id, revoked_at IS NOT NULL AS removed FROM paired_devices WHERE public_key = ${key}
      `,
    });
    return Option.getOrUndefined(yield* find(publicKey));
  });

/** The public key of the phone `id`, which stays its own where a restored workspace gives the
 * number to another one. */
export const keyOfPhone = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const find = SqlSchema.findOneOption({
      Request: Schema.Int,
      Result: Schema.Struct({ publicKey: Schema.Uint8Array }),
      execute: (phone) => sql`
        SELECT public_key AS publicKey FROM paired_devices
        WHERE id = ${phone} AND revoked_at IS NULL
      `,
    });
    const found = yield* find(id);
    return Option.isNone(found) ? yield* new PhoneNotFound({ id }) : found.value.publicKey;
  });

/**
 * Saves a phone the person allowed, and answers with its id. It fails for a key that was allowed
 * before, so no way leads back in for the key of a removed phone.
 */
export const pairPhone = (phone: { readonly name: string; readonly publicKey: Uint8Array }) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const at = yield* now;
    const add = SqlSchema.findOne({
      Request: Schema.Struct({ name: Schema.String, publicKey: Schema.Uint8Array }),
      Result: Schema.Struct({ id: Schema.Int }),
      execute: ({ name, publicKey }) => sql`
        INSERT INTO paired_devices (device_name, public_key, last_seen_at)
        VALUES (${name}, ${publicKey}, ${at})
        RETURNING id
      `,
    });
    return (yield* add(phone)).id;
  });

/** Notes that the phone is connected now. */
export const sawPhone = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`UPDATE paired_devices SET last_seen_at = ${yield* now} WHERE id = ${id}`;
  });

/** Keeps what the phone `id` calls itself from now on. A removed one keeps the name it had. */
export const renamePhone = (id: number, name: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    // One statement, so a phone removed at the same moment takes no name after it.
    const rename = SqlSchema.findOneOption({
      Request: Schema.String,
      Result: Schema.Struct({ id: Schema.Int }),
      execute: (called) => sql`
        UPDATE paired_devices SET device_name = ${called}
        WHERE id = ${id} AND revoked_at IS NULL RETURNING id
      `,
    });
    if (Option.isNone(yield* rename(name))) yield* new PhoneNotFound({ id });
  });

/** Removes a phone. Its key stays, marked as removed, and is refused from then on. */
export const removePhone = (id: number) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const removed = yield* sql`
      UPDATE paired_devices SET revoked_at = ${yield* now}
      WHERE id = ${id} AND revoked_at IS NULL RETURNING id
    `;
    if (removed.length === 0) yield* new PhoneNotFound({ id });
  });

/** Forgets every phone, for a workspace restored from a copy, which may hold one removed since. */
export const forgetPhones = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`DELETE FROM paired_devices`;
});
