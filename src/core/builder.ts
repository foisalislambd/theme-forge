import { spawn, ChildProcess } from "node:child_process";
import { EventEmitter } from "node:events";
import os from "node:os";
import type { ResolvedConfig } from "./types";

export type BuildEvent =
  | { type: "start"; command: string; at: string }
  | { type: "log"; stream: "stdout" | "stderr"; chunk: string }
  | { type: "end"; code: number | null; durationMs: number; ok: boolean }
  | { type: "error"; message: string };

/**
 * Runs the project's build command in a child process and streams every line
 * of output through an EventEmitter so the editor can show a live console.
 * Only one build can run at a time.
 */
export class Builder extends EventEmitter {
  private proc: ChildProcess | null = null;
  private startedAt = 0;

  constructor(private config: ResolvedConfig) {
    super();
  }

  get running(): boolean {
    return this.proc !== null;
  }

  start(commandOverride?: string): boolean {
    if (this.proc) return false;
    const command = commandOverride || this.config.buildCommand;
    this.startedAt = Date.now();

    const isWin = os.platform() === "win32";
    const shell = isWin ? "cmd.exe" : "/bin/sh";
    const shellFlag = isWin ? "/c" : "-c";

    this.emit("event", {
      type: "start",
      command,
      at: new Date().toISOString(),
    } satisfies BuildEvent);

    try {
      this.proc = spawn(shell, [shellFlag, command], {
        cwd: this.config.projectRoot,
        env: { ...process.env, FORCE_COLOR: "0" },
      });
    } catch (err) {
      this.emit("event", {
        type: "error",
        message: (err as Error).message,
      } satisfies BuildEvent);
      this.proc = null;
      return false;
    }

    this.proc.stdout?.on("data", (d: Buffer) =>
      this.emit("event", {
        type: "log",
        stream: "stdout",
        chunk: d.toString(),
      } satisfies BuildEvent)
    );
    this.proc.stderr?.on("data", (d: Buffer) =>
      this.emit("event", {
        type: "log",
        stream: "stderr",
        chunk: d.toString(),
      } satisfies BuildEvent)
    );

    this.proc.on("close", (code) => {
      this.emit("event", {
        type: "end",
        code,
        durationMs: Date.now() - this.startedAt,
        ok: code === 0,
      } satisfies BuildEvent);
      this.proc = null;
    });

    this.proc.on("error", (err) => {
      this.emit("event", {
        type: "error",
        message: err.message,
      } satisfies BuildEvent);
      this.proc = null;
    });

    return true;
  }

  stop(): void {
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
    }
  }
}
