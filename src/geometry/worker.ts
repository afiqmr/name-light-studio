/// <reference lib="webworker" />
import Module, { type ManifoldToplevel } from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import type { Font } from 'opentype.js';
import { buildDesign, parseFont } from './engine';
import type { FromWorker, ToWorker } from './protocol';

const fonts = new Map<string, Font>();
let wasm: ManifoldToplevel | null = null;
const queue: ToWorker[] = [];

function post(msg: FromWorker, transfer: Transferable[] = []) {
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg, transfer);
}

function handle(msg: ToWorker) {
  if (msg.type === 'font') {
    try {
      fonts.set(msg.fontId, parseFont(msg.buffer));
      post({ type: 'fontOk', fontId: msg.fontId });
    } catch (e) {
      post({ type: 'error', fontId: msg.fontId, message: `Could not read font: ${(e as Error).message}` });
    }
    return;
  }
  const font = fonts.get(msg.fontId);
  if (!font) {
    post({ type: 'error', reqId: msg.reqId, message: 'Font not loaded yet.' });
    return;
  }
  try {
    const reqId = msg.reqId;
    const result = buildDesign(wasm!, font, msg.text, msg.params, (done, total, char) =>
      post({ type: 'progress', reqId, done, total, char }),
    );
    const transfer: Transferable[] = [];
    for (const p of result.parts) transfer.push(p.positions.buffer, p.indices.buffer);
    post({ type: 'result', reqId: msg.reqId, result }, transfer);
  } catch (e) {
    post({ type: 'error', reqId: msg.reqId, message: (e as Error).message });
  }
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  if (!wasm) queue.push(ev.data);
  else handle(ev.data);
};

Module({ locateFile: () => wasmUrl }).then((m) => {
  m.setup();
  wasm = m;
  post({ type: 'ready' });
  while (queue.length) handle(queue.shift()!);
});
