// Minimal ACP client over newline-delimited JSON-RPC on stdio.
// Raw on purpose: the spike needs to see every message on the wire.
import { spawn, type ChildProcess } from "node:child_process";
import { appendFileSync } from "node:fs";

type Json = any;

export interface AcpOptions {
  command: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  wireLog: string; // every message in and out, one JSON per line
  onRequest: (method: string, params: Json) => Promise<Json>;
  onNotification: (method: string, params: Json) => void;
}

export class AcpConnection {
  readonly proc: ChildProcess;
  private readonly exited = Promise.withResolvers<void>();
  private nextId = 1;
  private pending = new Map<number, { resolve: (v: Json) => void; reject: (e: Error) => void }>();
  private buffer = "";
  stderr = "";

  constructor(private opts: AcpOptions) {
    this.proc = spawn(opts.command, opts.args, {
      cwd: opts.cwd,
      env: opts.env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.proc.stdout!.setEncoding("utf8");
    this.proc.stdout!.on("data", (chunk: string) => this.onData(chunk));
    this.proc.stderr!.setEncoding("utf8");
    this.proc.stderr!.on("data", (chunk: string) => {
      this.stderr += chunk;
    });
    this.proc.once("exit", (code, signal) => {
      for (const p of this.pending.values())
        p.reject(new Error(`agent exited (${code ?? signal})`));
      this.pending.clear();
      this.exited.resolve();
    });
  }

  private log(direction: "out" | "in", msg: Json) {
    appendFileSync(this.opts.wireLog, JSON.stringify({ t: Date.now(), direction, msg }) + "\n");
  }

  private send(msg: Json) {
    this.log("out", msg);
    this.proc.stdin!.write(JSON.stringify(msg) + "\n");
  }

  private onData(chunk: string) {
    this.buffer += chunk;
    let nl: number;
    while ((nl = this.buffer.indexOf("\n")) >= 0) {
      const line = this.buffer.slice(0, nl).trim();
      this.buffer = this.buffer.slice(nl + 1);
      if (!line) continue;
      let msg: Json;
      try {
        msg = JSON.parse(line);
      } catch {
        this.log("in", { unparsed: line });
        continue;
      }
      this.log("in", msg);
      void this.dispatch(msg);
    }
  }

  private async dispatch(msg: Json) {
    if (msg.id !== undefined && msg.method === undefined) {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error)
        p.reject(
          new Error(
            `${msg.error.code}: ${msg.error.message} ${JSON.stringify(msg.error.data ?? "")}`,
          ),
        );
      else p.resolve(msg.result);
      return;
    }
    if (msg.id !== undefined && msg.method !== undefined) {
      try {
        const result = await this.opts.onRequest(msg.method, msg.params);
        this.send({ jsonrpc: "2.0", id: msg.id, result });
      } catch (e: any) {
        this.send({
          jsonrpc: "2.0",
          id: msg.id,
          error: { code: -32603, message: String(e?.message ?? e) },
        });
      }
      return;
    }
    if (msg.method !== undefined) this.opts.onNotification(msg.method, msg.params);
  }

  request(method: string, params: Json, timeoutMs = 120_000): Promise<Json> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`timeout waiting for ${method}`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => (clearTimeout(timer), resolve(v)),
        reject: (e) => (clearTimeout(timer), reject(e)),
      });
      this.send({ jsonrpc: "2.0", id, method, params });
    });
  }

  notify(method: string, params: Json) {
    this.send({ jsonrpc: "2.0", method, params });
  }

  async close() {
    if (this.proc.exitCode !== null || this.proc.signalCode !== null) return;
    this.proc.stdin!.end();
    const timer = setTimeout(() => this.proc.kill("SIGTERM"), 3000);
    const hard = setTimeout(() => this.proc.kill("SIGKILL"), 8000);
    await this.exited.promise;
    clearTimeout(timer);
    clearTimeout(hard);
  }
}
