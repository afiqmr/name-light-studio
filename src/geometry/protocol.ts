import type { BuildResult, DesignParams } from './types';

export type ToWorker =
  | { type: 'font'; fontId: string; buffer: ArrayBuffer }
  | { type: 'build'; reqId: number; fontId: string; text: string; params: DesignParams };

export type FromWorker =
  | { type: 'ready' }
  | { type: 'fontOk'; fontId: string }
  | { type: 'progress'; reqId: number; done: number; total: number; char: string }
  | { type: 'result'; reqId: number; result: BuildResult }
  | { type: 'error'; reqId?: number; fontId?: string; message: string };
