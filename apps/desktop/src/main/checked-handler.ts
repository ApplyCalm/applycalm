import { Schema } from "effect";

/**
 * Wraps an IPC handler so that it runs only for the app's own page, and only on input its schema
 * accepts (rule 26). The page and any frame in it are untrusted callers.
 */
export function checkedHandler<T, R>(
  input: Schema.ConstraintDecoder<T>,
  run: (value: T) => R | Promise<R>,
): (trusted: boolean, raw: unknown) => Promise<R> {
  const decode = Schema.decodeUnknownSync(input);
  return async (trusted, raw) => {
    if (!trusted) throw new Error("The sender is not the app's own page.");
    return run(decode(raw));
  };
}
