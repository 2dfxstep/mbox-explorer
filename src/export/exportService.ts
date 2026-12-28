/**
 * Сервис массовой выгрузки: фоновый воркер (чтение архива + сборка ZIP/MBOX)
 * с резервным путём в главном потоке (yield каждые 4 письма).
 * terminate() перед каждым запуском и при отмене.
 */
import ExportWorker from '../workers/exportWorker?worker&inline';
import { buildExport, type ExportFormat } from './builder';
import { exportFileName, type ExportItem } from './mass';

export type ExportEvent =
  | { type: 'progress'; done: number; total: number }
  | { type: 'done'; blob: Blob; fileName: string }
  | { type: 'error'; message: string };

export interface ExportService {
  export(items: ExportItem[], file: File, format: ExportFormat, sourceName: string | null, onEvent: (ev: ExportEvent) => void): void;
  terminate(): void;
}

export function createExportService(): ExportService {
  let worker: Worker | null = null;
  let runId = 0;

  const stop = (): void => {
    if (worker) {
      worker.terminate();
      worker = null;
    }
  };

  return {
    export(items, file, format, sourceName, onEvent) {
      stop();
      const id = ++runId;
      const isStale = () => id !== runId;
      const fileName = exportFileName(sourceName, format === 'zip' ? 'zip' : 'mbox');
      try {
        worker = new ExportWorker();
        worker.onmessage = (e) => {
          if (isStale()) return;
          const ev = e.data as { type: string; done?: number; total?: number; data?: Uint8Array; mime?: string };
          if (ev.type === 'progress') {
            onEvent({ type: 'progress', done: ev.done ?? 0, total: ev.total ?? 0 });
          } else if (ev.type === 'done' && ev.data) {
            onEvent({ type: 'done', blob: new Blob([ev.data as Uint8Array<ArrayBuffer>], { type: ev.mime ?? 'application/octet-stream' }), fileName });
            stop();
          }
        };
        worker.onerror = (err) => {
          if (isStale()) return;
          const msg = err?.message ?? '';
          if (/allocation|memory|out of memory/i.test(msg)) {
            onEvent({ type: 'error', message: msg });
            stop();
            return;
          }
          void runFallback(items, file, format, fileName, onEvent, isStale);
        };
        worker.postMessage({ type: 'export', file, format, items });
      } catch {
        void runFallback(items, file, format, fileName, onEvent, isStale);
      }
    },
    terminate() {
      stop();
    },
  };
}

/** Резервный путь в главном потоке (когда воркеры недоступны). */
async function runFallback(items: ExportItem[], file: File, format: ExportFormat, fileName: string, onEvent: (ev: ExportEvent) => void, isStale: () => boolean): Promise<void> {
  try {
    const read = async (start: number, end: number): Promise<Uint8Array> => new Uint8Array(await file.slice(start, end).arrayBuffer());
    let sinceYield = 0;
    const res = await buildExport(items, format, read, (done: number, total: number) => {
      if (isStale()) throw new Error('stale');
      if (++sinceYield % 4 === 0 || done === total) onEvent({ type: 'progress', done, total });
    });
    if (isStale()) return;
    onEvent({ type: 'done', blob: new Blob([res.data as Uint8Array<ArrayBuffer>], { type: res.mime }), fileName });
  } catch (err) {
    if (isStale()) return;
    const msg = err instanceof Error ? err.message : String(err);
    onEvent({ type: 'error', message: /allocation|memory|out of memory/i.test(msg) ? msg : msg || 'export failed' });
  }
}
