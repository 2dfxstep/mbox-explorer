import { indexFile } from '../mbox/indexer';
import { parseMessageSafe } from '../mime/parse';
import type { Email } from 'postal-mime';
import type { MsgIndexEntry, ParsedMessage, ScanWarning } from '../types';

type WorkerInput =
  | { type: 'index'; file: File }
  | { type: 'parse'; seq: number; start: number; end: number; file: File; withRaw?: boolean };

type WorkerOutput =
  | { type: 'progress'; messages: number; bytes: number; totalBytes: number }
  | { type: 'batch'; entries: MsgIndexEntry[] }
  | { type: 'indexed'; error: string | null; warnings: ScanWarning[] }
  | { type: 'parsed'; seq: number; message: ParsedMessage | null; email: Email | null; raw: Uint8Array | null; error: string | null };

const ctx = self as unknown as {
  postMessage(m: WorkerOutput): void;
  onmessage: ((e: MessageEvent<WorkerInput>) => void) | null;
};

let currentFile: File | null = null;

function describeError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

const RAW_LIMIT = 32 * 1024 * 1024; // исходник MIME не передаём для очень больших писем

ctx.onmessage = async (event) => {
  const msg = event.data;
  if (msg.type === 'index') {
    currentFile = msg.file;
    try {
      const outcome = await indexFile(msg.file, {
        onProgress: (messages, bytes, totalBytes) => {
          ctx.postMessage({ type: 'progress', messages, bytes, totalBytes });
        },
        onBatch: (entries) => {
          ctx.postMessage({ type: 'batch', entries });
        },
      });
      ctx.postMessage({ type: 'indexed', error: outcome.error === 'empty-file'
        ? 'Файл пуст: в нём нет данных для разбора.'
        : outcome.error === 'invalid-format'
          ? 'Файл не распознан как MBOX: не найдено ни одной строки-разделителя «From …».'
          : null, warnings: outcome.warnings });
    } catch (e) {
      ctx.postMessage({ type: 'indexed', error: 'Не удалось прочитать часть файла: ' + describeError(e), warnings: [] });
    }
    return;
  }
  if (msg.type === 'parse') {
    let message: ParsedMessage | null = null;
    let email: Email | null = null;
    let raw: Uint8Array | null = null;
    let error: string | null = null;
    try {
      const f = msg.file ?? currentFile;
      if (!f) throw new Error('Файл архива не открыт');
      const buf = await f.slice(msg.start, msg.end).arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (msg.withRaw && bytes.byteLength <= RAW_LIMIT) raw = bytes;
      const parsed = await parseMessageSafe(bytes);
      message = parsed.message;
      email = parsed.email;
    } catch (e) {
      error = 'Ошибка разбора письма: ' + describeError(e);
    }
    ctx.postMessage({ type: 'parsed', seq: msg.seq, message, email, raw, error });
  }
};
