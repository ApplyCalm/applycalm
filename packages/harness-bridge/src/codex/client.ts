// ApplyCalm's client for Codex's app server (ARCHITECTURE §3.1). It sends requests and reads
// their answers. It starts no thread: the lockdown that every thread needs is a task of its own.
import { Data, Deferred, Effect, PubSub, Schema, type Scope, Stream } from "effect";
import { type Incoming, readMessage, type Reply } from "./wire.ts";

/** Codex stopped answering: its process ended, or it sent what the client cannot read. */
export class CodexGone extends Data.TaggedError("CodexGone")<{ readonly message: string }> {}

/** Codex answered a request with an error. */
export class CodexRefused extends Data.TaggedError("CodexRefused")<{
  readonly method: string;
  readonly code: number;
  readonly message: string;
}> {}

/** ApplyCalm will not do what Codex asked. Codex gets an error answer. */
export class Declined extends Data.TaggedError("Declined")<{ readonly message: string }> {}

/** How the client answers a request Codex makes of it, such as an approval, by Codex's own `id`. */
export type Answerer = (
  method: string,
  params: unknown,
  id?: number | string,
) => Effect.Effect<unknown, Declined>;

// With no answerer, the client refuses every request (ARCHITECTURE §3.3, item 4).
const refuseAll: Answerer = (method) =>
  Effect.fail(new Declined({ message: `ApplyCalm answers no ${method}` }));

/** One line each way: what the client writes to Codex, and what Codex writes back. */
export interface Transport {
  readonly send: (line: string) => Effect.Effect<void, CodexGone>;
  readonly lines: Stream.Stream<string, CodexGone>;
}

/** Something Codex tells the client without being asked, such as a turn's progress. */
export interface CodexEvent {
  readonly method: string;
  readonly params: unknown;
}

/** Hears each event before the client reads the line after it, such as a request about it. */
export type Heard = (event: CodexEvent) => Effect.Effect<void>;

export interface CodexClient {
  /** Sends one request, and reads Codex's answer with `answer`. */
  readonly request: <A>(
    method: string,
    params: unknown,
    answer: Schema.Decoder<A>,
  ) => Effect.Effect<A, CodexGone | CodexRefused | Schema.SchemaError>;
  /** Sends one notification, which Codex does not answer. */
  readonly notify: (method: string) => Effect.Effect<void, CodexGone>;
  /** Waits until Codex stops, and says why. */
  readonly stopped: Effect.Effect<CodexGone>;
  /** Hears what Codex tells the client from now on, until the scope closes. */
  readonly subscribe: Effect.Effect<PubSub.Subscription<CodexEvent>, never, Scope.Scope>;
}

interface Waiting {
  readonly method: string;
  readonly answer: Deferred.Deferred<unknown, CodexGone | CodexRefused>;
}

// What one client knows: the requests that wait for an answer, and why Codex stopped, once it has.
interface Session {
  readonly waiting: Map<number | string, Waiting>;
  stopped: CodexGone | undefined;
  readonly ended: Deferred.Deferred<CodexGone>;
  readonly events: PubSub.PubSub<CodexEvent>;
  readonly reply: (message: unknown) => Effect.Effect<void, CodexGone>;
  readonly answer: Answerer;
  readonly heard: Heard;
  nextId: number;
}

const stopSession = (session: Session, gone: CodexGone) =>
  Effect.suspend(() => {
    session.stopped ??= gone;
    const answers = [...session.waiting.values()].map((request) => request.answer);
    session.waiting.clear();
    return Effect.forEach(answers, (answer) => Deferred.fail(answer, gone), { discard: true }).pipe(
      Effect.andThen(Deferred.succeed(session.ended, session.stopped)),
    );
  });

const settle = (session: Session, reply: Reply): Effect.Effect<void, CodexGone> => {
  const request = session.waiting.get(reply.id);
  if (request === undefined) {
    return Effect.fail(
      new CodexGone({ message: `Codex answered request ${reply.id}, which the client never sent` }),
    );
  }
  session.waiting.delete(reply.id);
  if ("error" in reply) {
    const refused = new CodexRefused({
      method: request.method,
      code: reply.error.code,
      message: `Codex refused ${request.method}: ${reply.error.message}`,
    });
    return Effect.asVoid(Deferred.fail(request.answer, refused));
  }
  return Effect.asVoid(Deferred.succeed(request.answer, reply.result));
};

const handle = (
  session: Session,
  message: Incoming,
): Effect.Effect<void, CodexGone, Scope.Scope> => {
  if (!("id" in message)) {
    const event = { method: message.method, params: message.params };
    return Effect.asVoid(
      Effect.andThen(session.heard(event), PubSub.publish(session.events, event)),
    );
  }
  if ("method" in message) {
    const { id } = message;
    return session.answer(message.method, message.params, id).pipe(
      Effect.matchEffect({
        onSuccess: (result) => session.reply({ id, result }),
        onFailure: (declined) =>
          session.reply({ id, error: { code: -32000, message: declined.message } }),
      }),
      // An answer can wait on the person, so it runs beside the reader. A reply that cannot be
      // sent means Codex is gone, which the reader reports.
      Effect.ignore,
      Effect.forkScoped,
      Effect.asVoid,
    );
  }
  return settle(session, message);
};

const receive = (session: Session) => (line: string) =>
  readMessage(line).pipe(
    Effect.mapError(
      () => new CodexGone({ message: `Codex wrote a line that is not a message: ${line}` }),
    ),
    Effect.flatMap((message) => handle(session, message)),
  );

const requestOn =
  (session: Session, transport: Transport) =>
  <A>(method: string, params: unknown, answer: Schema.Decoder<A>) =>
    Effect.gen(function* () {
      if (session.stopped !== undefined) return yield* session.stopped;
      const id = session.nextId;
      session.nextId += 1;
      const reply = yield* Deferred.make<unknown, CodexGone | CodexRefused>();
      session.waiting.set(id, { method, answer: reply });
      yield* transport.send(`${JSON.stringify({ id, method, params })}\n`);
      return yield* Schema.decodeUnknownEffect(answer)(yield* Deferred.await(reply));
    });

/** A client on `transport`. It reads Codex's output until the scope closes. */
export const makeCodexClient = (
  transport: Transport,
  answer: Answerer = refuseAll,
  heard: Heard = () => Effect.void,
): Effect.Effect<CodexClient, never, Scope.Scope> =>
  Effect.gen(function* () {
    const ended = yield* Deferred.make<CodexGone>();
    const events = yield* PubSub.unbounded<CodexEvent>();
    const reply = (message: unknown) => transport.send(`${JSON.stringify(message)}\n`);
    const session: Session = {
      waiting: new Map(),
      stopped: undefined,
      ended,
      events,
      reply,
      answer,
      heard,
      nextId: 0,
    };
    const stop = (gone: CodexGone) => stopSession(session, gone);
    yield* transport.lines.pipe(
      Stream.runForEach(receive(session)),
      Effect.andThen(stop(new CodexGone({ message: "Codex stopped: its output ended" }))),
      Effect.catch(stop),
      Effect.forkScoped,
    );
    const notify = (method: string) =>
      Effect.suspend(() =>
        session.stopped === undefined
          ? transport.send(`${JSON.stringify({ method })}\n`)
          : Effect.fail(session.stopped),
      );
    const client: CodexClient = {
      request: requestOn(session, transport),
      notify,
      stopped: Deferred.await(ended),
      subscribe: PubSub.subscribe(events),
    };
    return client;
  });

/**
 * The next event Codex sent, or why Codex stopped once every event it sent is read. The client
 * hears each event before it hears Codex stop, so an event already sent is never lost to the stop.
 */
export const nextEvent = (client: CodexClient, events: PubSub.Subscription<CodexEvent>) =>
  Effect.gen(function* () {
    const [sent] = yield* PubSub.takeUpTo(events, 1);
    if (sent !== undefined) return sent;
    return yield* Effect.raceFirst(
      PubSub.take(events),
      Effect.flatMap(client.stopped, Effect.fail),
    );
  });

/** Who ApplyCalm says it is to Codex. Codex puts the name and version in its user agent. */
export const CLIENT_INFO = { name: "applycalm", title: null, version: "0.0.1" };

/** What Codex says of itself in answer to the handshake, from Codex's own schema. */
export const InitializeAnswer = Schema.Struct({
  codexHome: Schema.String,
  platformFamily: Schema.String,
  platformOs: Schema.String,
  userAgent: Schema.String,
});

/** The handshake every session starts with: `initialize`, then the `initialized` notification. */
export const initialize = (client: CodexClient, info: typeof CLIENT_INFO) =>
  Effect.gen(function* () {
    const answer = yield* client.request(
      "initialize",
      { clientInfo: info, capabilities: { experimentalApi: true } },
      InitializeAnswer,
    );
    yield* client.notify("initialized");
    return answer;
  });
