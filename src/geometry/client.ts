// Main-thread wrapper around the geometry worker. Coalesces rapid build
// requests: while one build runs, only the newest pending request is kept.

import type { FromWorker, ToWorker } from './protocol';
import type { BuildResult, DesignParams } from './types';

type BuildReq = { fontId: string; text: string; params: DesignParams };
type Waiter = { resolve: (r: BuildResult) => void; reject: (e: Error) => void };
export type Progress = { done: number; total: number; char: string };

export class GeometryClient {
  private worker: Worker;
  private nextId = 1;
  private busy = false;
  private pending: { req: BuildReq; waiter: Waiter } | null = null;
  private inflight = new Map<number, Waiter>();
  private fontWaiters = new Map<string, Waiter[]>();
  private loadedFonts = new Set<string>();
  /** Called with per-letter progress of the build that is running. */
  onProgress: ((p: Progress) => void) | null = null;

  constructor() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (ev: MessageEvent<FromWorker>) => this.onMessage(ev.data);
  }

  hasFont(id: string) {
    return this.loadedFonts.has(id);
  }

  loadFont(fontId: string, buffer: ArrayBuffer): Promise<void> {
    return new Promise((resolve, reject) => {
      const list = this.fontWaiters.get(fontId) ?? [];
      list.push({ resolve: () => resolve(), reject });
      this.fontWaiters.set(fontId, list);
      this.send({ type: 'font', fontId, buffer }, [buffer]);
    });
  }

  build(req: BuildReq): Promise<BuildResult> {
    return new Promise((resolve, reject) => {
      if (this.pending) this.pending.waiter.reject(new Error('superseded'));
      this.pending = { req, waiter: { resolve, reject } };
      this.pump();
    });
  }

  private pump() {
    if (this.busy || !this.pending) return;
    const { req, waiter } = this.pending;
    this.pending = null;
    const reqId = this.nextId++;
    this.inflight.set(reqId, waiter);
    this.busy = true;
    this.send({ type: 'build', reqId, ...req });
  }

  private send(msg: ToWorker, transfer: Transferable[] = []) {
    this.worker.postMessage(msg, transfer);
  }

  private onMessage(msg: FromWorker) {
    switch (msg.type) {
      case 'fontOk': {
        this.loadedFonts.add(msg.fontId);
        this.fontWaiters.get(msg.fontId)?.forEach((w) => w.resolve(undefined as never));
        this.fontWaiters.delete(msg.fontId);
        break;
      }
      case 'progress': {
        this.onProgress?.({ done: msg.done, total: msg.total, char: msg.char });
        break;
      }
      case 'result': {
        this.inflight.get(msg.reqId)?.resolve(msg.result);
        this.inflight.delete(msg.reqId);
        this.busy = false;
        this.pump();
        break;
      }
      case 'error': {
        if (msg.fontId) {
          this.fontWaiters.get(msg.fontId)?.forEach((w) => w.reject(new Error(msg.message)));
          this.fontWaiters.delete(msg.fontId);
        }
        if (msg.reqId !== undefined) {
          this.inflight.get(msg.reqId)?.reject(new Error(msg.message));
          this.inflight.delete(msg.reqId);
          this.busy = false;
          this.pump();
        }
        break;
      }
    }
  }
}
