import { MboxScanner } from './scanner';
import type { MsgIndexEntry, ScanWarning } from '../types';

export type IndexErrorCode = 'empty-file' | 'invalid-format';

export interface IndexOutcome {
  messages: MsgIndexEntry[];
  warnings: ScanWarning[];
  noFromLine: boolean;
  error: IndexErrorCode | null;
}

export interface IndexHandlers {
  /** Вызывается по мере обработки: количество писем, обработано байт, всего байт. */
  onProgress?: (messages: number, bytes: number, totalBytes: number) => void;
  /** Вызывается с накопленными записями индекса (пакетами). */
  onBatch?: (entries: MsgIndexEntry[]) => void;
  minProgressIntervalMs?: number;
  /** Пауза между блоками — если индексация идёт вне Worker. */
  yieldEveryChunk?: boolean;
}

/**
 * Потоковая индексация через File API: файл не попадает в память целиком,
 * читается блоками по 1 МиБ. Индекс накапливается в Scanner.
 */
export async function indexFile(file: File, handlers: IndexHandlers = {}): Promise<IndexOutcome> {
  const scanner = new MboxScanner();
  const totalBytes = file.size;
  const chunkSize = 1 << 20;
  const minInterval = handlers.minProgressIntervalMs ?? 150;
  let lastProgressAt = 0;
  let position = 0;
  let sentUpTo = 0;

  if (totalBytes === 0) {
    return { messages: [], warnings: [], noFromLine: true, error: 'empty-file' };
  }

  while (position < totalBytes) {
    const end = Math.min(position + chunkSize, totalBytes);
    const buf = new Uint8Array(await file.slice(position, end).arrayBuffer());
    scanner.feed(buf);
    position = end;
    if (handlers.onBatch && scanner.messages.length > sentUpTo) {
      handlers.onBatch(scanner.messages.slice(sentUpTo));
      sentUpTo = scanner.messages.length;
    }
    const now = Date.now();
    if (handlers.onProgress && now - lastProgressAt >= minInterval) {
      lastProgressAt = now;
      handlers.onProgress(scanner.messages.length, scanner.processedBytes, totalBytes);
    }
    if (handlers.yieldEveryChunk) await new Promise<void>((r) => setTimeout(r, 0));
  }

  const result = scanner.finish();
  if (handlers.onBatch && result.messages.length > sentUpTo) {
    handlers.onBatch(result.messages.slice(sentUpTo));
  }
  handlers.onProgress?.(result.messages.length, totalBytes, totalBytes);
  let error: IndexErrorCode | null = null;
  // Файл без единого заголовка письма — это не MBOX (или пустой мусор).
  const noHeaders = result.messages.every((m) => m.from == null && m.subject == null && m.messageId == null);
  if (result.noFromLine && (result.messages.length === 0 || noHeaders)) error = 'invalid-format';
  return {
    messages: result.messages,
    warnings: result.warnings,
    noFromLine: result.noFromLine,
    error,
  };
}
