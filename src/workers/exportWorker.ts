/**
 * Фоновый массовый экспорт: последовательно читает письма из архива и
 * собирает ZIP с EML или MBOX (см. export/builder.ts). Отмена — terminate().
 */
import { buildExport, type ExportFormat } from '../export/builder';

type WorkerInput = {
  type: 'export';
  file: File;
  format: ExportFormat;
  items: { key: number; start: number; end: number; subject?: string; from?: string; dateMs: number | null }[];
};

type WorkerOutput =
  | { type: 'progress'; done: number; total: number }
  | { type: 'done'; data: Uint8Array; mime: string };

const ctx = self as unknown as {
  postMessage(m: WorkerOutput, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<WorkerInput>) => void) | null;
};

ctx.onmessage = async (event) => {
  const msg = event.data;
  if (msg.type !== 'export') return;
  const { file, format, items } = msg;
  let lastProgress = 0;
  const read = (start: number, end: number): Promise<Uint8Array> => file.slice(start, end).arrayBuffer().then((b) => new Uint8Array(b));
  const res = await buildExport(items, format, read, (done: number, total: number) => {
    const now = Date.now();
    if (now - lastProgress > 120 || done === total) {
      lastProgress = now;
      ctx.postMessage({ type: 'progress', done, total });
    }
  });
  ctx.postMessage({ type: 'done', data: res.data, mime: res.mime }, [res.data.buffer]);
};
