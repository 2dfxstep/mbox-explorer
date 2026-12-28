import IndexWorker from '../workers/indexWorker?worker&inline';
import { indexFile } from './indexer';
import { parseMessageSafe } from '../mime/parse';
import type { Email } from 'postal-mime';
import type { MsgIndexEntry, ParsedMessage, ScanWarning } from '../types';

export interface MailServiceEvent {
  type: 'progress' | 'batch' | 'done' | 'cancelled';
  messages?: number;
  bytes?: number;
  totalBytes?: number;
  entries?: MsgIndexEntry[];
  warnings?: ScanWarning[];
  error?: string | null;
}

export interface ParseResult {
  message: ParsedMessage | null;
  email: Email | null;
  raw: Uint8Array | null;
  error: string | null;
}

/**
 * Сервис работы с открытым архивом: индексация в фоновом потоке и разбор
 * выбранного письма в отдельном потоке, чтобы список оставался отзывчивым.
 * Если Worker недоступен (некоторые браузеры из file://) — резервный путь
 * в главном потоке с уступкой цикла.
 */
export interface MailService {
  index(onEvent: (e: MailServiceEvent) => void): void; // отмена — только terminate(), события «cancelled» нет
  parse(start: number, end: number): Promise<ParseResult>;
  cancelIndex(): void;
  terminate(): void;
}

export function createMailService(file: File): MailService {
  let indexWorker: Worker | null = null;
  let parseWorker: Worker | null = null;
  const pending = new Map<number, (r: ParseResult) => void>();
  let seq = 0;

  function spawnIndex(): Worker | null {
    try {
      return new IndexWorker();
    } catch {
      return null;
    }
  }
  function spawnParse(): Worker | null {
    try {
      return new IndexWorker();
    } catch {
      return null;
    }
  }

  async function parseFallback(start: number, end: number): Promise<ParseResult> {
    try {
      const buf = await file.slice(start, end).arrayBuffer();
      const bytes = new Uint8Array(buf);
      const parsed = await parseMessageSafe(bytes);
      return { message: parsed.message, email: parsed.email, raw: bytes, error: null };
    } catch (e) {
      return {
        message: null,
        email: null,
        raw: null,
        error: 'Ошибка разбора письма: ' + (e instanceof Error ? e.message : String(e)),
      };
    }
  }

  return {
    index(onEvent) {
      const worker = spawnIndex();
      if (!worker) {
        // Резервный путь: главный поток
        void (async () => {
          try {
            const outcome = await indexFile(file, {
              yieldEveryChunk: true,
              onProgress: (messages, bytes, totalBytes) => onEvent({ type: 'progress', messages, bytes, totalBytes }),
              onBatch: (entries) => onEvent({ type: 'batch', entries }),
            });
            onEvent({
              type: 'done',
              warnings: outcome.warnings,
              error: outcome.error === 'empty-file'
                ? 'Файл пуст: в нём нет данных для разбора.'
                : outcome.error === 'invalid-format'
                  ? 'Файл не распознан как MBOX: не найдено ни одной строки-разделителя «From …».'
                  : null,
            });
          } catch (e) {
            onEvent({ type: 'done', warnings: [], error: 'Не удалось прочитать часть файла: ' + (e instanceof Error ? e.message : String(e)) });
          }
        })();
        return;
      }
      indexWorker = worker;
      worker.onmessage = (e: MessageEvent) => {
        const m = e.data as {
          type: string; messages?: number; bytes?: number; totalBytes?: number;
          entries?: MsgIndexEntry[]; error?: string | null; warnings?: ScanWarning[];
        };
        if (m.type === 'progress') onEvent({ type: 'progress', messages: m.messages, bytes: m.bytes, totalBytes: m.totalBytes });
        else if (m.type === 'batch') onEvent({ type: 'batch', entries: m.entries ?? [] });
        else if (m.type === 'indexed') onEvent({ type: 'done', warnings: m.warnings ?? [], error: m.error ?? null });
      };
      worker.onerror = (ev: ErrorEvent) => {
        onEvent({ type: 'done', warnings: [], error: 'Ошибка индексации: ' + (ev.message || 'неизвестная ошибка') });
      };
      worker.postMessage({ type: 'index', file });
    },
    parse(start, end) {
      if (parseWorker) {
        try {
          parseWorker.terminate();
        } catch {
          /* игнорируем */
        }
      }
      const worker = spawnParse();
      if (!worker) return parseFallback(start, end);
      parseWorker = worker;
      const s = ++seq;
      return new Promise<ParseResult>((resolve) => {
        pending.set(s, resolve);
        worker.onmessage = (e: MessageEvent) => {
          const m = e.data as {
            type: string; seq?: number; message?: ParsedMessage | null; email?: Email | null; raw?: Uint8Array | null; error?: string | null;
          };
          if (m.type === 'parsed' && m.seq === s) {
            const resolveFn = pending.get(s);
            pending.delete(s);
            resolveFn?.({
              message: m.message ?? null,
              email: m.email ?? null,
              raw: m.raw ?? null,
              error: m.error ?? null,
            });
          }
        };
        worker.onerror = () => {
          const resolveFn = pending.get(s);
          pending.delete(s);
          resolveFn?.({ message: null, email: null, raw: null, error: 'Ошибка фонового разбора письма' });
        };
        worker.postMessage({ type: 'parse', seq: s, start, end, file, withRaw: true });
      });
    },
    cancelIndex() {
      if (indexWorker) {
        try {
          indexWorker.terminate();
        } catch {
          /* игнорируем */
        }
        indexWorker = null;
      }
    },
    terminate() {
      this.cancelIndex();
      if (parseWorker) {
        try {
          parseWorker.terminate();
        } catch {
          /* игнорируем */
        }
        parseWorker = null;
      }
    },
  };
}
